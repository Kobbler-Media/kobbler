//! The lists behind "See all" on Home's discover rows.

use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_metadata::video_metadata::tmdb::title_lists::{ReleaseOrder, TitleList};
use kobbler_search::discover_items::attach_status;
use kobbler_search::title_lists::{self, Cursor, Filter, GENRES, genre_named};
use serde::Deserialize;
use serde_json::json;

const DEFAULT_LIMIT: usize = 40;
const MAX_LIMIT: usize = 60;
const NEW_DAYS: i64 = 90;
/// Further back than film goes, which is how a client asks for all time.
const MAX_DAYS: i64 = 55_000;
/// Under this a score means little, and most of what TMDB lists is nothing anyone has heard of.
const MIN_VOTES: u32 = 10;

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum TitleType {
    Movie,
    Tv,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum Sort {
    Newest,
    Popular,
    Rating,
}

#[derive(Deserialize)]
pub struct ListQuery {
    #[serde(rename = "type")]
    title_type: Option<TitleType>,
    sort: Option<Sort>,
    days: Option<i64>,
    min_score: Option<f64>,
    min_votes: Option<u32>,
    genre: Option<String>,
    service: Option<i32>,
    cursor: Option<String>,
    limit: Option<usize>,
}

fn refuse(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

fn not_for_kids() -> Response {
    refuse(
        StatusCode::NOT_FOUND,
        "This list is not available on a Kids profile",
    )
}

/// GET /api/v1/admin/discover/new
pub async fn new(state: State<AppState>, auth: AuthUser, q: Query<ListQuery>) -> Response {
    list(TitleList::New, state, auth, q).await
}

/// GET /api/v1/admin/discover/popular
pub async fn popular(state: State<AppState>, auth: AuthUser, q: Query<ListQuery>) -> Response {
    list(TitleList::Popular, state, auth, q).await
}

/// GET /api/v1/admin/discover/trending
pub async fn trending(state: State<AppState>, auth: AuthUser, q: Query<ListQuery>) -> Response {
    list(TitleList::Trending, state, auth, q).await
}

async fn list(
    list: TitleList,
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ListQuery>,
) -> Response {
    if auth.is_kids {
        return not_for_kids();
    }
    if list == TitleList::Trending && (q.sort.is_some() || q.service.is_some()) {
        return refuse(
            StatusCode::BAD_REQUEST,
            "Trending can't be sorted or narrowed to a service",
        );
    }
    let genre = match q.genre.as_deref().filter(|g| !g.is_empty()) {
        None => None,
        Some(name) => match genre_named(name) {
            Some(genre) => Some(genre),
            None => return refuse(StatusCode::BAD_REQUEST, format!("Unknown genre: {name}")),
        },
    };
    let from = match q.cursor.as_deref().filter(|c| !c.is_empty()) {
        None => Cursor::START,
        Some(cursor) => match Cursor::parse(cursor) {
            Some(cursor) => cursor,
            None => return refuse(StatusCode::BAD_REQUEST, "Invalid cursor"),
        },
    };
    let tmdb = match TmdbProvider::configured(&state.pool).await {
        Ok(Some(tmdb)) => tmdb,
        Ok(None) => return refuse(StatusCode::SERVICE_UNAVAILABLE, "TMDB is not set up"),
        Err(e) => {
            return refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("Failed to read the TMDB settings: {e}"),
            );
        }
    };

    let wants = |t: TitleType| q.title_type.is_none_or(|asked| asked == t);
    let order = match (q.sort, list) {
        (Some(Sort::Newest), _) | (None, TitleList::New) => ReleaseOrder::Newest,
        (Some(Sort::Rating), _) => ReleaseOrder::Rating,
        (Some(Sort::Popular), _) | (None, _) => ReleaseOrder::Popular,
    };
    // What is popular or trending stands on that, votes or not; any other order needs them.
    let min_votes = match list {
        TitleList::New => MIN_VOTES,
        _ if order != ReleaseOrder::Popular => MIN_VOTES,
        _ => 0,
    };
    let filter = Filter {
        list,
        movies: wants(TitleType::Movie) && auth.sections.has_title("movie"),
        shows: wants(TitleType::Tv) && auth.sections.has_title("tv"),
        region: state.runtime_config.discover_region().await,
        days: q
            .days
            .or((list == TitleList::New).then_some(NEW_DAYS))
            .map(|days| days.clamp(1, MAX_DAYS)),
        order,
        min_votes: q.min_votes.unwrap_or(min_votes),
        min_score: q.min_score,
        genre,
        service_id: q.service,
    };
    let limit = q.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    match title_lists::list(&state.pool, &tmdb, &filter, from, limit).await {
        Ok(page) => Json(json!({
            "items": attach_status(&state.pool, page.items).await,
            "next_cursor": page.next_cursor,
        }))
        .into_response(),
        Err(e) => refuse(StatusCode::BAD_GATEWAY, format!("TMDB error: {e}")),
    }
}

/// GET /api/v1/admin/discover/new/filters
pub async fn filters(State(state): State<AppState>, auth: AuthUser) -> Response {
    if auth.is_kids {
        return not_for_kids();
    }
    let services = state.runtime_config.get().await.discover_streaming_services;
    Json(json!({
        "genres": GENRES.iter().map(|g| g.name).collect::<Vec<_>>(),
        "services": services,
    }))
    .into_response()
}

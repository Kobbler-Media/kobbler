//! The lists behind "See all" on Home's discover rows.

use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_metadata::discover_art::art_url;
use kobbler_metadata::video_metadata::VideoProviderError;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_metadata::video_metadata::tmdb::title_lists::{NamedKind, TitleList};
use kobbler_search::browse_choices::{LANGUAGES, NETWORKS, STUDIOS};
use kobbler_search::discover_items::{DiscoverItem, LeaveOut, attach_status, title_key};
use kobbler_search::genre_art;
use kobbler_search::list_params::{self, CERTIFICATES, ListParams, Usual};
use kobbler_search::title_lists::{self, Cursor, Filter, GENRES, Releases};
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use std::collections::BTreeMap;

const DEFAULT_LIMIT: usize = 40;
const MAX_LIMIT: usize = 60;
/// Rounds of reading on to fill a page that lost titles someone has. A list they have nearly all
/// of comes back short instead, with a cursor.
const FILL_ROUNDS: usize = 5;

#[derive(Deserialize)]
pub struct PageQuery {
    cursor: Option<String>,
    limit: Option<usize>,
    /// What to do with titles there is a file of; the server's setting unless given.
    owned: Option<Owned>,
}

impl PageQuery {
    /// Asking to see everything brings back wanted titles too.
    pub(crate) fn leaves_out(&self, usually_owned: bool) -> LeaveOut {
        LeaveOut {
            owned: self
                .owned
                .map_or(usually_owned, |owned| owned == Owned::Hide),
            wanted: self.owned != Some(Owned::Show),
        }
    }
}

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Owned {
    Show,
    Hide,
}

pub(crate) fn refuse(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

pub(crate) fn not_for_kids() -> Response {
    refuse(
        StatusCode::NOT_FOUND,
        "This list is not available on a Kids profile",
    )
}

/// GET /api/v1/admin/discover/new
pub async fn new(
    state: State<AppState>,
    auth: AuthUser,
    params: Query<ListParams>,
    page: Query<PageQuery>,
) -> Response {
    list(TitleList::New, state, auth, params, page).await
}

/// GET /api/v1/admin/discover/popular
pub async fn popular(
    state: State<AppState>,
    auth: AuthUser,
    params: Query<ListParams>,
    page: Query<PageQuery>,
) -> Response {
    list(TitleList::Popular, state, auth, params, page).await
}

/// GET /api/v1/admin/discover/upcoming
pub async fn upcoming(
    state: State<AppState>,
    auth: AuthUser,
    params: Query<ListParams>,
    page: Query<PageQuery>,
) -> Response {
    list(TitleList::Upcoming, state, auth, params, page).await
}

/// GET /api/v1/admin/discover/trending
pub async fn trending(
    state: State<AppState>,
    auth: AuthUser,
    params: Query<ListParams>,
    page: Query<PageQuery>,
) -> Response {
    list(TitleList::Trending, state, auth, params, page).await
}

async fn list(
    list: TitleList,
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<ListParams>,
    Query(page): Query<PageQuery>,
) -> Response {
    if auth.is_kids {
        return not_for_kids();
    }
    let config = state.runtime_config.get().await;
    let filter = match params.filter(list, &Usual::from(&config), auth.sections) {
        Ok(filter) => filter,
        Err(message) => return refuse(StatusCode::BAD_REQUEST, message),
    };
    let from = match page.cursor.as_deref().filter(|c| !c.is_empty()) {
        None => Cursor::START,
        Some(cursor) => match Cursor::parse(cursor) {
            Some(cursor) => cursor,
            None => return refuse(StatusCode::BAD_REQUEST, "Invalid cursor"),
        },
    };
    let tmdb = match tmdb(&state).await {
        Ok(tmdb) => tmdb,
        Err(refused) => return refused,
    };
    let leave_out = page.leaves_out(config.discover_hide_owned);
    let limit = page.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    match read(&state.pool, &tmdb, &filter, from, limit, leave_out).await {
        Ok(found) => Json(json!({
            "items": attach_status(&state.pool, found.items).await,
            "next_cursor": found.next.map(Cursor::encode),
        }))
        .into_response(),
        Err(e) => refuse(StatusCode::BAD_GATEWAY, format!("TMDB error: {e}")),
    }
}

/// Reads on until `limit` titles are left after taking out the ones to leave out.
pub(crate) async fn read(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    filter: &Filter,
    mut from: Cursor,
    limit: usize,
    leave_out: LeaveOut,
) -> Result<Releases, VideoProviderError> {
    let mut items: Vec<DiscoverItem> = Vec::with_capacity(limit);
    let mut next = None;
    for _ in 0..FILL_ROUNDS {
        let room = limit - items.len();
        let mut found = title_lists::list(pool, tmdb, filter, from, room).await?;
        leave_out.apply(pool, &mut found.items).await;
        found
            .items
            .retain(|new| items.iter().all(|held| title_key(held) != title_key(new)));
        items.extend(found.items);
        next = found.next;
        match next {
            Some(cursor) if items.len() < limit => from = cursor,
            _ => break,
        }
    }
    Ok(Releases { items, next })
}

pub(crate) async fn tmdb(state: &AppState) -> Result<TmdbProvider, Response> {
    match TmdbProvider::configured(&state.pool).await {
        Ok(Some(tmdb)) => Ok(tmdb),
        Ok(None) => Err(refuse(
            StatusCode::SERVICE_UNAVAILABLE,
            "TMDB is not set up",
        )),
        Err(e) => Err(refuse(
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("Failed to read the TMDB settings: {e}"),
        )),
    }
}

#[derive(Deserialize)]
pub struct NamedQuery {
    q: Option<String>,
    /// Comma separated, to name what a link was narrowed by.
    ids: Option<String>,
}

/// GET /api/v1/admin/discover/keywords
pub async fn keywords(state: State<AppState>, _auth: AuthUser, q: Query<NamedQuery>) -> Response {
    named(NamedKind::Keyword, state, q).await
}

/// GET /api/v1/admin/discover/studios
pub async fn studios(state: State<AppState>, _auth: AuthUser, q: Query<NamedQuery>) -> Response {
    named(NamedKind::Studio, state, q).await
}

async fn named(
    kind: NamedKind,
    State(state): State<AppState>,
    Query(q): Query<NamedQuery>,
) -> Response {
    let ids = match list_params::ids("ids", &q.ids) {
        Ok(ids) => ids,
        Err(message) => return refuse(StatusCode::BAD_REQUEST, message),
    };
    let text = q.q.unwrap_or_default();
    if ids.is_empty() && text.trim().is_empty() {
        return Json(json!([])).into_response();
    }
    let tmdb = match tmdb(&state).await {
        Ok(tmdb) => tmdb,
        Err(refused) => return refused,
    };
    let found = if ids.is_empty() {
        tmdb.find_named(kind, text.trim()).await
    } else {
        futures::future::try_join_all(ids.into_iter().take(20).map(|id| tmdb.named(kind, id))).await
    };
    match found {
        Ok(found) => Json(found).into_response(),
        Err(e) => refuse(StatusCode::BAD_GATEWAY, format!("TMDB error: {e}")),
    }
}

/// GET /api/v1/admin/discover/new/filters
pub async fn filters(State(state): State<AppState>, auth: AuthUser) -> Response {
    if auth.is_kids {
        return not_for_kids();
    }
    let config = state.runtime_config.get().await;
    let services = config.discover_streaming_services;
    let genre_art: BTreeMap<String, String> = genre_art::sources(&state.pool)
        .await
        .into_iter()
        .map(|(genre, src)| (genre, art_url(&src)))
        .collect();
    Json(json!({
        "genres": GENRES.iter().map(|g| g.name).collect::<Vec<_>>(),
        "genre_art": genre_art,
        "genre_kinds": GENRES.iter().map(|g| (g.name, g.kinds())).collect::<BTreeMap<_, _>>(),
        "services": services,
        "networks": NETWORKS.iter().map(|&(id, name)| json!({ "id": id, "name": name })).collect::<Vec<_>>(),
        "studios": STUDIOS.iter().map(|&(id, name)| json!({ "id": id, "name": name })).collect::<Vec<_>>(),
        "languages": LANGUAGES.iter().map(|&(id, name)| json!({ "id": id, "name": name })).collect::<Vec<_>>(),
        "default_language": config.discover_language,
        "certificates": CERTIFICATES,
        "hides_owned": config.discover_hide_owned,
    }))
    .into_response()
}

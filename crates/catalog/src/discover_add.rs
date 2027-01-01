use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use futures::{StreamExt, TryStreamExt, stream};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use uuid::Uuid;

use super::discover::{
    DiscoverShowSpec, enqueue_show_enrich, ensure_discover_show, ensure_season, provider_episodes,
    sync_episodes,
};
use super::discover_watchlist::{enqueue_movie_enrich, ensure_discover_movie};
use super::library::insert_book;
use super::library::types::{AuthorInput, BookCreateRequest};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_db::library_status::book_status;
use kobbler_db::repositories::watchlist;
use kobbler_metadata::video_metadata::{EpisodeDetails, VideoProviderError};

type Failure = (StatusCode, Json<Value>);

const SEASONS_AT_ONCE: usize = 4;

#[derive(Debug, Deserialize)]
pub struct AddRequest {
    media_type: String,
    #[serde(flatten)]
    spec: DiscoverShowSpec,
    /// Seasons whose episodes have to exist by the time this answers.
    #[serde(default)]
    seasons: Vec<u32>,
    #[serde(flatten)]
    book: BookSpec,
}

/// What only a book has.
#[derive(Debug, Deserialize)]
struct BookSpec {
    #[serde(default)]
    authors: Vec<String>,
    publisher: Option<String>,
    page_count: Option<i32>,
}

#[derive(Debug, Serialize)]
struct Added {
    media_type: &'static str,
    media_id: Uuid,
    seasons: Vec<AddedSeason>,
}

#[derive(Debug, Serialize)]
struct AddedSeason {
    season_id: Uuid,
    season_number: u32,
    episodes: Vec<AddedEpisode>,
}

#[derive(Debug, Serialize)]
struct AddedEpisode {
    episode_id: Uuid,
    episode_number: u32,
}

/// POST /api/v1/admin/discover/add
///
/// Gives a title from Discover a place in the library, wanting nothing, so that what needs one
/// (watched, a rating, a shelf, a download) can be done to it next. Safe to repeat.
pub async fn add_discover_title(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<AddRequest>,
) -> Response {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    let added = match body.media_type.as_str() {
        "tv" => add_show(&state, &body.spec, &body.seasons).await,
        "movie" => add_movie(&state, &body.spec).await,
        "book" => add_book(&state, body.spec, body.book).await,
        other => Err(error(
            StatusCode::BAD_REQUEST,
            format!("Invalid media_type: {other}. Must be 'tv', 'movie' or 'book'."),
        )),
    };
    added.map(Json).into_response()
}

async fn add_movie(state: &AppState, spec: &DiscoverShowSpec) -> Result<Added, Failure> {
    let (media_id, created) = ensure_discover_movie(&state.pool, spec)
        .await
        .map_err(failed)?;
    if created {
        enqueue_movie_enrich(state, media_id, &spec.title).await;
        let _ = state
            .library_events
            .send(LibraryEvent::movie_updated(media_id));
    }
    Ok(Added {
        media_type: watchlist::MOVIE,
        media_id,
        seasons: vec![],
    })
}

async fn add_book(
    state: &AppState,
    spec: DiscoverShowSpec,
    book: BookSpec,
) -> Result<Added, Failure> {
    let mut identifiers = match spec.identifiers {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    };
    let provider_id = match identifiers.get(&spec.provider).and_then(Value::as_str) {
        Some(id) => id.to_string(),
        None => {
            identifiers.insert(spec.provider.clone(), json!(spec.provider_id));
            spec.provider_id
        }
    };
    let media_id = match book_status(&state.pool, &spec.provider, &provider_id).await {
        Some(found) => found.id,
        None => insert_book(
            state,
            &BookCreateRequest {
                title: spec.title,
                authors: Some(
                    book.authors
                        .into_iter()
                        .map(|name| AuthorInput {
                            name,
                            hardcover_id: None,
                        })
                        .collect(),
                ),
                description: spec.description,
                publisher: book.publisher,
                identifiers: Some(identifiers.into()),
                genres: spec.genres,
                page_count: book.page_count,
                rating: spec.rating,
                rating_count: spec.rating_count,
                cover_url: spec.poster_url,
                ..Default::default()
            },
        )
        .await
        .map_err(failed)?,
    };
    Ok(Added {
        media_type: "book",
        media_id,
        seasons: vec![],
    })
}

async fn add_show(
    state: &AppState,
    spec: &DiscoverShowSpec,
    seasons: &[u32],
) -> Result<Added, Failure> {
    let pool = &state.pool;
    // Asked for before anything is written, so a provider that is down leaves nothing behind.
    let found: Vec<(u32, Vec<EpisodeDetails>)> = stream::iter(seasons.iter().copied())
        .map(|n| async move {
            Ok::<_, VideoProviderError>((n, provider_episodes(pool, spec, n).await?))
        })
        .buffered(SEASONS_AT_ONCE)
        .try_collect()
        .await
        .map_err(|e| {
            error(
                StatusCode::BAD_GATEWAY,
                format!("{} error: {e}", spec.provider),
            )
        })?;

    let (media_id, created) = ensure_discover_show(pool, spec).await.map_err(failed)?;
    let mut added = Vec::with_capacity(found.len());
    for (season_number, episodes) in found {
        let season_id = ensure_season(pool, media_id, season_number)
            .await
            .map_err(failed)?;
        let ids = sync_episodes(pool, season_id, &episodes)
            .await
            .map_err(failed)?;
        added.push(AddedSeason {
            season_id,
            season_number,
            episodes: ids
                .into_iter()
                .zip(&episodes)
                .map(|(episode_id, e)| AddedEpisode {
                    episode_id,
                    episode_number: e.episode_number,
                })
                .collect(),
        });
    }
    if created {
        enqueue_show_enrich(state, media_id, &spec.title).await;
        let _ = state
            .library_events
            .send(LibraryEvent::tv_show_updated(media_id));
    }
    Ok(Added {
        media_type: watchlist::SHOW,
        media_id,
        seasons: added,
    })
}

fn failed(e: impl std::fmt::Display) -> Failure {
    error(
        StatusCode::INTERNAL_SERVER_ERROR,
        format!("Failed to add to library: {e}"),
    )
}

fn error(status: StatusCode, message: String) -> Failure {
    (status, Json(json!({ "error": message })))
}

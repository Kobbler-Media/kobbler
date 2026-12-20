//! Serves cached Discover artwork.

use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use kobbler_app::state::AppState;
use kobbler_db::images::{IMMUTABLE, image_response};
use kobbler_metadata::discover_art::{art_key, cached_art, is_tmdb_art};
use serde::Deserialize;
use tracing::debug;

#[derive(Debug, Deserialize)]
pub struct ArtQuery {
    pub src: String,
}

/// GET /api/v1/discover/art?src=<TMDB image URL>
///
/// Public like the library's own image routes: an <img> tag carries no bearer token.
pub async fn serve(
    State(state): State<AppState>,
    Query(query): Query<ArtQuery>,
    headers: HeaderMap,
) -> Response {
    if !is_tmdb_art(&query.src) {
        return (StatusCode::BAD_REQUEST, "not TMDB art").into_response();
    }
    match cached_art(&state.config.storage_root, &query.src).await {
        Ok(bytes) => image_response(bytes, &art_key(&query.src), IMMUTABLE, &headers),
        Err(e) => {
            debug!(src = %query.src, error = %e, "Discover art unavailable");
            (StatusCode::BAD_GATEWAY, "art unavailable").into_response()
        }
    }
}

//! Serves cached Discover artwork.

use crate::discover_art::art_key;
use crate::discover_art::cached_art;
use crate::discover_art::is_tmdb_art;
use crate::state::AppState;
use axum::extract::Query;
use axum::extract::State;
use axum::http::HeaderMap;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::response::Response;
use kobbler_db::images::image_response;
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
        Ok(bytes) => image_response(bytes, &art_key(&query.src), &headers),
        Err(e) => {
            debug!(src = %query.src, error = %e, "Discover art unavailable");
            (StatusCode::BAD_GATEWAY, "art unavailable").into_response()
        }
    }
}

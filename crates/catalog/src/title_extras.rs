//! What a title page shows besides the title: related titles, its film series, a trailer and scores.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_search::discover_items::attach_status;
use kobbler_search::title_extras::{self, TitleKind};
use serde_json::json;

fn refuse(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

/// GET /api/v1/admin/discover/{media_type}/{provider}/{provider_id}/extras
pub async fn get(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((media_type, provider, id)): Path<(String, String, String)>,
) -> Response {
    let kind = match media_type.as_str() {
        "movie" => TitleKind::Movie,
        "tv" => TitleKind::Tv,
        other => return refuse(StatusCode::BAD_REQUEST, format!("No extras for: {other}")),
    };
    if provider != "tmdb" || id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return refuse(StatusCode::BAD_REQUEST, "Extras need a TMDB id");
    }
    // None of what comes back carries a rating a Kids profile could be held to.
    if auth.is_kids {
        return refuse(StatusCode::NOT_FOUND, "Not available on a Kids profile");
    }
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
    let mut extras = match title_extras::extras(&state.pool, &tmdb, kind, &id).await {
        Ok(extras) => extras,
        Err(e) => return refuse(StatusCode::BAD_GATEWAY, format!("TMDB error: {e}")),
    };
    extras
        .related
        .retain(|item| auth.sections.has_title(&item.media_type));
    let scores = match &extras.imdb_id {
        Some(imdb_id) => title_extras::scores(&state.pool, imdb_id).await,
        None => None,
    };
    let collection = match extras.collection {
        Some(series) => Some(json!({
            "name": series.name,
            "items": attach_status(&state.pool, series.items).await,
        })),
        None => None,
    };
    Json(json!({
        "related": attach_status(&state.pool, extras.related).await,
        "collection": collection,
        "trailer": extras.trailer,
        "scores": scores,
    }))
    .into_response()
}

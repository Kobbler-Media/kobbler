//! A movie's extras: the titles on its Blu-ray other than the film itself.

use crate::AppState;
use crate::repositories::{disc_titles, movie_files};
use crate::routes::AuthUser;
use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Serialize)]
pub struct ExtraResponse {
    pub file_id: Uuid,
    /// Sent back as `disc_playlist` when opening a playback session.
    pub disc_playlist: i32,
    pub kind: String,
    pub name: Option<String>,
    pub duration_seconds: f64,
}

fn internal(e: impl std::fmt::Display) -> Response {
    tracing::error!(error = %e, "movie extras database error");
    (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
}

/// GET /api/v1/admin/movies/{id}/extras
pub async fn list(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<ExtraResponse>>, Response> {
    if auth.is_kids
        && !crate::kids::movie_allowed(&state.pool, id)
            .await
            .unwrap_or(false)
    {
        return Err((StatusCode::NOT_FOUND, "movie not found").into_response());
    }
    let Some(file) = movie_files::get_preferred_available(&state.pool, id)
        .await
        .map_err(internal)?
    else {
        return Ok(Json(Vec::new()));
    };
    let extras = disc_titles::list_by_movie_file(&state.pool, file.id)
        .await
        .map_err(internal)?
        .into_iter()
        .filter(|t| Some(t.playlist) != file.disc_playlist)
        .map(|t| ExtraResponse {
            file_id: file.id,
            disc_playlist: t.playlist,
            kind: t.kind,
            name: t.name,
            duration_seconds: t.duration_seconds,
        })
        .collect();
    Ok(Json(extras))
}

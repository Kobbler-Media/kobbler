//! Characters that look like one person, to merge or wave off.

use std::collections::HashSet;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use super::book_cast::vetting_cast;
use kobbler_app::book_cast_vetting::error::{fail, internal};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::{
    book_cast_triage as triage, book_cast_vetting as vetting, book_casts,
};
use kobbler_media::book_cast::duplicates;

/// GET /api/v1/admin/books/{book_id}/cast/duplicates
pub async fn list(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
) -> Response {
    if let Err(r) = vetting_cast(&state, &auth, book_id).await {
        return r;
    }
    let (characters, lines, dismissed) = match tokio::try_join!(
        vetting::characters(&state.pool, book_id),
        book_casts::lines(&state.pool, book_id, None),
        triage::not_same(&state.pool, book_id),
    ) {
        Ok(v) => v,
        Err(e) => return internal(e),
    };
    let mut apart: HashSet<(Uuid, Uuid)> = duplicates::talking(&lines);
    apart.extend(dismissed.into_iter().map(|(a, b)| duplicates::pair(a, b)));
    Json(json!({"duplicates": duplicates::find(&characters, &apart)})).into_response()
}

#[derive(Debug, Deserialize)]
pub struct DismissRequest {
    pub from: Uuid,
    pub into: Uuid,
}

/// POST /api/v1/admin/books/{book_id}/cast/duplicates/dismiss — the two are
/// not one person, so stop offering them.
pub async fn dismiss(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
    Json(req): Json<DismissRequest>,
) -> Response {
    if let Err(r) = vetting_cast(&state, &auth, book_id).await {
        return r;
    }
    if req.from == req.into {
        return fail(StatusCode::BAD_REQUEST, "a character is always itself");
    }
    for id in [req.from, req.into] {
        match vetting::character(&state.pool, book_id, id).await {
            Ok(Some(_)) => {}
            Ok(None) => return fail(StatusCode::NOT_FOUND, "no such character"),
            Err(e) => return internal(e),
        }
    }
    match triage::dismiss(&state.pool, book_id, req.from, req.into).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => internal(e),
    }
}

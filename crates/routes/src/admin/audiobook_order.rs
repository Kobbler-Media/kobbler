//! The play order of an audiobook's files, set by hand when names and tags get it wrong.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;
use tracing::error;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::audiobook_files;
use kobbler_db::repositories::audiobook_files::Reorder;

#[derive(Deserialize)]
pub struct OrderRequest {
    file_ids: Vec<Uuid>,
}

/// PUT /api/v1/admin/books/{book_id}/audio-files/order
pub async fn set_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<String>,
    Json(req): Json<OrderRequest>,
) -> Response {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    let Ok(book_id) = Uuid::parse_str(&book_id) else {
        return (StatusCode::BAD_REQUEST, "invalid book id").into_response();
    };
    match audiobook_files::set_order(&state.pool, book_id, &req.file_ids).await {
        Ok(Reorder::Saved) => StatusCode::NO_CONTENT.into_response(),
        Ok(Reorder::NoFiles) => (StatusCode::NOT_FOUND, "no audio files").into_response(),
        Ok(Reorder::NotEveryFile) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "the order must list each of the book's files once" })),
        )
            .into_response(),
        Err(e) => {
            error!(error = %e, %book_id, "failed to save the audio file order");
            (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
        }
    }
}

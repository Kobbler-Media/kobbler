//! Removing many library titles at once.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use kobbler_app::library_delete;
use kobbler_app::library_delete::{FileFate, Outcome, Reclaimed};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{RepositoryError, books};

/// Files are deleted within the request, so a bigger selection goes in several.
const MAX_TITLES: usize = 100;

#[derive(Debug, Deserialize)]
pub struct BulkDeleteRequest {
    pub kind: LibraryKind,
    pub ids: Vec<Uuid>,
    pub delete_files: bool,
}

#[derive(Debug, Default, Serialize)]
struct BulkDeleteResponse {
    deleted: usize,
    files_deleted: usize,
    bytes_freed: u64,
    /// Titles still in the library, and why.
    failed: Vec<FailedTitle>,
}

#[derive(Debug, Serialize)]
struct FailedTitle {
    id: Uuid,
    title: String,
    reason: String,
}

impl BulkDeleteResponse {
    fn add(&mut self, reclaimed: Reclaimed) {
        self.files_deleted += reclaimed.files;
        self.bytes_freed += reclaimed.bytes;
    }
}

/// POST /api/v1/admin/library/bulk-delete
///
/// An id that no longer exists is skipped: the selection can race a delete elsewhere.
pub async fn bulk_delete(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<BulkDeleteRequest>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    if body.ids.is_empty() || body.ids.len() > MAX_TITLES {
        let error = format!("ids must hold between 1 and {MAX_TITLES} titles");
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": error }))).into_response();
    }

    let mut response = BulkDeleteResponse::default();
    for &id in &body.ids {
        if let Err(e) = delete_one(&state, auth.user_id, &body, id, &mut response).await {
            tracing::error!(error = %e, kind = ?body.kind, %id, "bulk delete failed for a title");
            response.failed.push(FailedTitle {
                id,
                title: id.to_string(),
                reason: "database error".to_string(),
            });
        }
    }
    tracing::info!(
        kind = ?body.kind,
        deleted = response.deleted,
        files = response.files_deleted,
        bytes = response.bytes_freed,
        failed = response.failed.len(),
        "Bulk library delete"
    );
    Json(response).into_response()
}

async fn delete_one(
    state: &AppState,
    user_id: Uuid,
    body: &BulkDeleteRequest,
    id: Uuid,
    response: &mut BulkDeleteResponse,
) -> Result<(), RepositoryError> {
    let fate = if body.delete_files {
        FileFate::Delete
    } else {
        FileFate::Keep
    };
    if fate == FileFate::Keep
        && body.kind == LibraryKind::Book
        && library_delete::is_stored_by_kobbler(state, id).await?
    {
        response.failed.push(FailedTitle {
            id,
            title: books::get_title(&state.pool, id).await?.unwrap_or_default(),
            reason: "Kobbler stores this book itself, so its file cannot be kept without it"
                .to_string(),
        });
        return Ok(());
    }
    match library_delete::delete_title(state, user_id, body.kind, id, fate).await? {
        Outcome::Deleted(reclaimed) => {
            response.deleted += 1;
            response.add(reclaimed);
        }
        Outcome::NotFound => {}
        Outcome::Stuck {
            title,
            reason,
            reclaimed,
        } => {
            response.add(reclaimed);
            response.failed.push(FailedTitle { id, title, reason });
        }
    }
    Ok(())
}

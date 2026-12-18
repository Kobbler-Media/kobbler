//! POST /api/v1/admin/wanted/bulk: one action over many wanted items. Each item goes
//! through the same handler its own page uses, so a bulk unwant is exactly N unwants.

use axum::{
    Json,
    body::to_bytes,
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::routes::AuthUser;
use crate::routes::admin::downloads::{RejectDownloadPath, RejectDownloadRequest, reject_download};
use crate::routes::admin::movies::{AppError, unwant_movie};
use crate::routes::admin::tv::unwant_season;

const BULK_LIMIT: usize = 500;

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BulkAction {
    Search,
    Unwant,
    /// Rejects the running download: Kobload skips that release and keeps looking.
    Cancel,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WantedKind {
    Book,
    Movie,
    TvSeason,
}

impl WantedKind {
    fn media_type(self) -> &'static str {
        match self {
            WantedKind::Book => "book",
            WantedKind::Movie => "movie",
            WantedKind::TvSeason => "tv_season",
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
pub struct BulkItem {
    pub kind: WantedKind,
    pub id: Uuid,
}

#[derive(Debug, Deserialize)]
pub struct BulkWantedRequest {
    pub action: BulkAction,
    pub items: Vec<BulkItem>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Done,
    /// Gone, or nothing to act on (no running download to cancel).
    Skipped,
    Failed,
}

#[derive(Debug, Serialize)]
pub struct BulkResult {
    #[serde(flatten)]
    pub item: BulkItem,
    pub outcome: Outcome,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct BulkWantedResponse {
    pub done: usize,
    pub skipped: usize,
    pub failed: usize,
    pub results: Vec<BulkResult>,
}

pub async fn bulk_wanted(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<BulkWantedRequest>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_contributor()
        .map_err(|_| AppError::Forbidden)?;
    if body.items.is_empty() {
        return Err(AppError::BadRequest("items must not be empty".into()));
    }
    if body.items.len() > BULK_LIMIT {
        return Err(AppError::BadRequest(format!(
            "Too many items in one request: {} (limit {BULK_LIMIT})",
            body.items.len()
        )));
    }

    let mut results = Vec::with_capacity(body.items.len());
    for item in body.items {
        let response = run(&state, &auth, body.action, item).await;
        results.push(settle(item, response).await);
    }
    let count = |o: Outcome| results.iter().filter(|r| r.outcome == o).count();
    Ok(Json(BulkWantedResponse {
        done: count(Outcome::Done),
        skipped: count(Outcome::Skipped),
        failed: count(Outcome::Failed),
        results,
    }))
}

async fn run(state: &AppState, auth: &AuthUser, action: BulkAction, item: BulkItem) -> Response {
    let st = State(state.clone());
    let auth = auth.clone();
    match (action, item.kind) {
        (BulkAction::Search, _) => super::search_wanted_now(st, auth, Path(item.id))
            .await
            .into_response(),
        (BulkAction::Unwant, WantedKind::Book) => super::delete_wanted(st, auth, Path(item.id))
            .await
            .into_response(),
        (BulkAction::Unwant, WantedKind::Movie) => {
            unwant_movie(st, auth, Path(item.id)).await.into_response()
        }
        (BulkAction::Unwant, WantedKind::TvSeason) => {
            unwant_season(st, auth, Path(item.id)).await.into_response()
        }
        (BulkAction::Cancel, kind) => reject_download(
            st,
            auth,
            Path(RejectDownloadPath {
                media_type: kind.media_type().to_string(),
                entity_id: item.id,
            }),
            Json(RejectDownloadRequest { reason: None }),
        )
        .await
        .into_response(),
    }
}

async fn settle(item: BulkItem, response: Response) -> BulkResult {
    let status = response.status();
    let (outcome, error) = if status.is_success() {
        (Outcome::Done, None)
    } else if status == StatusCode::NOT_FOUND {
        (Outcome::Skipped, None)
    } else {
        let body = to_bytes(response.into_body(), 64 * 1024)
            .await
            .unwrap_or_default();
        (Outcome::Failed, Some(error_text(status, &body)))
    };
    BulkResult {
        item,
        outcome,
        error,
    }
}

/// Handlers answer errors as plain text or as `{"error": ...}`.
fn error_text(status: StatusCode, body: &[u8]) -> String {
    let text = String::from_utf8_lossy(body);
    let text = serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(String::from))
        .unwrap_or_else(|| text.trim().to_string());
    if text.is_empty() {
        status.to_string()
    } else {
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_text_reads_both_error_shapes() {
        let cases: [(&[u8], &str); 3] = [
            (
                br#"{"error":"Kobload not configured"}"#,
                "Kobload not configured",
            ),
            (b"Kobload error: HTTP 500", "Kobload error: HTTP 500"),
            (b"", "502 Bad Gateway"),
        ];
        for (body, want) in cases {
            assert_eq!(error_text(StatusCode::BAD_GATEWAY, body), want);
        }
    }
}

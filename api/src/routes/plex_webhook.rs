//! `POST /api/v1/plex/webhook/{secret}` — unauthenticated; the secret in the path is the check.
//!
//! Plex posts every play, pause and stop on the server here, for every account. Only the ones
//! that leave a new position or a new watch behind start a sync, and only for that account.

use axum::extract::{Multipart, Path, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use serde::Deserialize;

use crate::routes::admin::plex::enqueue_sync;
use crate::state::AppState;
use kobbler_db::repositories::plex_sync;

const SYNC_EVENTS: &[&str] = &["media.pause", "media.stop", "media.scrobble"];

#[derive(Deserialize)]
struct Payload {
    event: String,
    #[serde(rename = "Account")]
    account: Option<Account>,
}

#[derive(Deserialize)]
struct Account {
    id: i64,
}

pub async fn plex_webhook(
    State(state): State<AppState>,
    Path(secret): Path<String>,
    mut multipart: Multipart,
) -> impl IntoResponse {
    match plex_sync::get_server(&state.pool).await {
        Ok(Some(server)) if server.webhook_secret == secret => {}
        Ok(_) => return StatusCode::NOT_FOUND,
        Err(e) => {
            tracing::warn!("Plex webhook: {e}");
            return StatusCode::INTERNAL_SERVER_ERROR;
        }
    }
    let mut payload = None;
    while let Ok(Some(field)) = multipart.next_field().await {
        if field.name() == Some("payload") {
            payload = field.text().await.ok();
            break;
        }
    }
    let Some(payload) = payload.and_then(|p| serde_json::from_str::<Payload>(&p).ok()) else {
        return StatusCode::BAD_REQUEST;
    };
    if let Some(account) = payload.account
        && SYNC_EVENTS.contains(&payload.event.as_str())
    {
        enqueue_sync(&state, serde_json::json!({ "plex_account_id": account.id })).await;
    }
    StatusCode::OK
}

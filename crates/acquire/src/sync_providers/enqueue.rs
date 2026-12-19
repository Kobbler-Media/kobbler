//! Queues a sync with a reading tracker.

use serde::{Deserialize, Serialize};

use crate::sync_providers::SyncAction;
use kobbler_db::queue::JobError;
use kobbler_db::repositories::devices;
use nats_jobs::Publisher;
use sqlx::PgPool;
use uuid::Uuid;

/// Queue a sync job for a device and book.
pub async fn queue_sync_job(
    pool: &PgPool,
    nats: &Publisher,
    device_id: Uuid,
    book_id: Uuid,
    provider_id: &str,
    action: SyncAction,
) -> Result<Uuid, JobError> {
    // Look up user_id from device
    let user_id = devices::get_user_id(pool, device_id).await.ok().flatten();

    queue_sync_job_for_user(pool, nats, user_id, device_id, book_id, provider_id, action).await
}

/// Queue a sync job for a specific user and book.
/// Use this for UI-triggered syncs where user_id is known.
pub async fn queue_sync_job_for_user(
    pool: &PgPool,
    nats: &Publisher,
    user_id: Option<Uuid>,
    device_id: Uuid,
    book_id: Uuid,
    provider_id: &str,
    action: SyncAction,
) -> Result<Uuid, JobError> {
    let display = kobbler_db::queue::fetch_job_display(pool, "book", book_id).await;
    let context = nats_jobs::JobContext::for_entity(
        "book",
        book_id,
        format!("Syncing {} to {}", action.action_name(), provider_id),
    )
    .with_display_opt(display);
    let payload = SyncProviderPayload {
        device_id,
        book_id,
        provider_id: provider_id.to_string(),
        action,
        user_id,
    };

    kobbler_db::queue::enqueue(
        pool,
        nats,
        "sync_provider",
        serde_json::to_value(payload)?,
        context,
    )
    .await
}

/// Payload for sync provider jobs.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncProviderPayload {
    pub device_id: Uuid,
    pub book_id: Uuid,
    pub provider_id: String,
    pub action: SyncAction,
    /// User ID for API key lookup
    #[serde(default)]
    pub user_id: Option<Uuid>,
}

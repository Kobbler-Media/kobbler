//! Sends new books on to the Kindles paired with a device.

use kobbler_db::db::DbPool;
use kobbler_db::queue as jobs;
use kobbler_db::queue::JobContext;
use kobbler_db::repositories::kindle;
use nats_jobs::Publisher;
use serde_json::json;
use tracing::warn;
use uuid::Uuid;

/// Trigger kindle delivery for a specific device if it's a kindle device with targets.
/// Called after creating DEVICE-scoped entitlements.
pub async fn trigger_kindle_delivery_if_needed(
    pool: &DbPool,
    nats: &Publisher,
    book_id: Uuid,
    device_id: Uuid,
) {
    let targets = match kindle::list_enabled_targets_for_device(pool, device_id).await {
        Ok(t) if !t.is_empty() => t,
        _ => return,
    };

    let display = kobbler_db::queue::fetch_job_display(pool, "book", book_id).await;
    for target in targets {
        let target_name = target
            .device_name
            .as_deref()
            .unwrap_or(&target.device_serial);
        let context =
            JobContext::for_entity("book", book_id, format!("Sending to Kindle: {target_name}"))
                .with_display_opt(display.clone());
        if let Err(e) = jobs::enqueue(
            pool,
            nats,
            "kindle_delivery",
            json!({
                "book_id": book_id,
                "target_id": target.id,
            }),
            context,
        )
        .await
        {
            warn!(error = %e, target_id = %target.id, "Failed to enqueue kindle delivery");
        }
    }
}

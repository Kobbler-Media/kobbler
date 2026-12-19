//! What every kind of want shares when it is kept in step with Kobload: which
//! statuses mean "still wanted", when a pattern is still right, and how a want
//! or a pattern drop is sent.

use std::collections::{HashMap, HashSet};

use nats_jobs::{JobContext, MediaWant, Publisher};
use serde_json::{Value, json};
use sqlx::PgPool;
use tracing::warn;
use uuid::Uuid;

use super::SOURCE_SYSTEM;
use crate::kobload::build_kobload_client;
use kobbler_core::runtime_config::RuntimeConfigManager;

pub const ACTIVE_STATUSES: [&str; 6] = [
    "wanted",
    "searching",
    "downloading",
    "watching",
    "ingesting",
    "search_failed",
];

pub fn is_active(want_status: &str) -> bool {
    ACTIVE_STATUSES.contains(&want_status)
}

/// A want Kobload has not yet taken up, or could not act on, is worth sending
/// again even while a pattern exists.
pub fn still_unanswered(want_status: &str) -> bool {
    matches!(want_status, "wanted" | "search_failed")
}

/// Kobload measures upgrades against what it imported, so a pattern is only
/// right while the item is wanted, or while the library still holds the file it
/// upgrades (`held_status` is what an import leaves behind for this kind).
pub fn should_have_pattern(want_status: &str, has_file: bool, held_status: &str) -> bool {
    is_active(want_status) || (want_status == held_status && has_file)
}

/// Queues a want job unless one for the same item is already waiting.
pub async fn queue(
    pool: &PgPool,
    publisher: &Publisher,
    job_type: &str,
    key: (&str, Uuid),
    payload: Value,
    context: JobContext,
) -> bool {
    let (field, id) = key;
    if kobbler_db::queue::has_active_job(pool, job_type, field, &id.to_string())
        .await
        .unwrap_or(false)
    {
        return false;
    }
    match kobbler_db::queue::enqueue_routine(pool, publisher, job_type, payload, context).await {
        Ok(_) => true,
        Err(e) => {
            warn!(job_type, id = %id, error = %e, "Failed to queue want");
            false
        }
    }
}

pub async fn drop_pattern(publisher: &Publisher, source_id: String) {
    let delete = nats_jobs::WatchPatternDelete {
        source_system: SOURCE_SYSTEM.to_string(),
        source_id,
    };
    if let Err(e) = publisher
        .enqueue_job("kobload", "watch_pattern_delete", json!(delete))
        .await
    {
        warn!(error = %e, "Failed to drop a Kobload pattern");
    }
}

/// Every Kobload source id Kobbler holds, or `None` when Kobload cannot be listed.
pub async fn kobload_source_ids(runtime_config: &RuntimeConfigManager) -> Option<HashSet<Uuid>> {
    Some(kobload_wants(runtime_config).await?.into_keys().collect())
}

/// The want behind every Kobload pattern Kobbler holds, or `None` when Kobload cannot be
/// listed.
pub async fn kobload_wants(
    runtime_config: &RuntimeConfigManager,
) -> Option<HashMap<Uuid, Option<MediaWant>>> {
    let client = build_kobload_client(&runtime_config.get().await).ok()?;
    match client.list_watch_patterns(Some(SOURCE_SYSTEM)).await {
        Ok(patterns) => Some(
            patterns
                .into_iter()
                .filter_map(|p| Some((p.source_id.parse().ok()?, p.media_want)))
                .collect(),
        ),
        Err(e) => {
            warn!(error = %e, "Failed to list Kobload patterns");
            None
        }
    }
}

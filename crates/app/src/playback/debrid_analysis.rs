//! When a cached debrid file needs analysing.

use kobbler_media::media_cache::episode_cache::{MediaKind, episode_cache_dir};
use nats_jobs::Publisher;
use serde_json::json;
use sqlx::PgPool;
use std::path::Path;
use tracing::info;
use uuid::Uuid;

/// Queue processing of the complete download at `cache_path`, once.
pub async fn enqueue(pool: &PgPool, publisher: &Publisher, session_id: Uuid, cache_path: &Path) {
    let cache_path_str = cache_path.to_string_lossy().to_string();
    let already_queued: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM job_status
            WHERE job_type = 'debrid_process'
              AND status IN ('pending', 'running')
              AND payload->>'cache_path' = $1
        )
        "#,
    )
    .bind(&cache_path_str)
    .fetch_one(pool)
    .await
    .unwrap_or(false);
    if already_queued {
        info!(
            session_id = %session_id,
            path = %cache_path_str,
            "Skipping debrid_process — job already queued for this file"
        );
        return;
    }

    info!(
        session_id = %session_id,
        path = %cache_path_str,
        "Triggering processing pipeline for cached debrid file"
    );
    let payload = json!({
        "session_id": session_id,
        "cache_path": cache_path_str,
    });
    let context = kobbler_db::queue::JobContext::for_entity(
        "debrid_session",
        session_id,
        "Processing cached debrid stream",
    );
    if let Err(e) =
        kobbler_db::queue::enqueue(pool, publisher, "debrid_process", payload, context).await
    {
        tracing::error!(session_id = %session_id, error = %e, "Failed to enqueue debrid_process job");
    }
}

/// Whether the download at `cache_path` lacks any of what processing leaves now: its
/// own seek thumbnails, a current analysis, and (with vision on) an embeddings attempt by
/// today's model. `None` is a download never processed. Blocking: reads the disk.
pub fn analysis_outdated(
    storage_root: &str,
    file: Option<Uuid>,
    cache_path: &str,
    vision: bool,
) -> bool {
    let Some(file_id) = file else {
        return true;
    };
    let thumbnails = kobbler_media::media_cache::debrid_file_cache_dir(Path::new(cache_path))
        .join("trickplay")
        .join("thumbnails.vtt");
    if !thumbnails.exists() {
        return true;
    }
    let dir = episode_cache_dir(storage_root, &MediaKind::DebridFile { file_id });
    let Some(manifest) = kobbler_media::media_cache::readers::read_manifest_at(&dir) else {
        return true;
    };
    manifest.pipeline_version < kobbler_media::media_cache::PIPELINE_VERSION
        || (vision
            && manifest.artefacts.embeddings.as_ref().is_none_or(|info| {
                kobbler_media::media_cache::readers::embeddings_model(info)
                    != Some(kobbler_media::embedding::EMBED_MODEL)
            }))
}

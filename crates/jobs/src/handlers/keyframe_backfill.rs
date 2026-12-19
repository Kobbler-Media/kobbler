//! Media backfill job handler.
//!
//! Scheduled job that finds video files needing work and routes them correctly:
//! - Unprobed files (no metadata) → media_probe (which chains to media_extract)
//! - Already-probed files missing keyframes, or with subtitle text not yet read →
//!   media_extract directly, which does only the parts that are missing

use async_trait::async_trait;
use kob_ffmpeg::subtitles::TEXT_CODECS;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobError, JobResult};
use kobbler_db::repositories::{movie_files, subtitle_tracks, tv_episode_files};
use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use tokio_util::sync::CancellationToken;
use tracing::info;
use uuid::Uuid;

use crate::handlers::media_extract::MediaExtractPayload;
use crate::handlers::media_probe::MediaProbePayload;

const SUBTITLE_CHECKS_PER_RUN: i64 = 500;

pub struct KeyframeBackfillHandler {
    pool: PgPool,
    publisher: Publisher,
    initial_scan_complete: Arc<AtomicBool>,
}

impl KeyframeBackfillHandler {
    pub fn new(pool: PgPool, publisher: Publisher, initial_scan_complete: Arc<AtomicBool>) -> Self {
        Self {
            pool,
            publisher,
            initial_scan_complete,
        }
    }
}

#[async_trait]
impl JobHandler for KeyframeBackfillHandler {
    fn job_type(&self) -> &'static str {
        "keyframe_backfill"
    }

    fn max_concurrent(&self) -> usize {
        1
    }

    async fn execute(
        &self,
        _job_id: Uuid,
        _payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        if !self.initial_scan_complete.load(Ordering::Acquire) {
            info!("Skipping keyframe backfill — initial media root scan not yet complete");
            return Ok(json!({"status": "skipped", "reason": "initial_scan_pending"}));
        }

        let mut enqueued = 0usize;
        let mut skipped_active = 0usize;
        let mut skipped_failed = 0usize;

        // Unprobed files need full media_probe (fast metadata, then chains to media_extract)
        let unprobed_movies = movie_files::list_needing_probe(&self.pool)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("DB error: {e}")))?;
        let unprobed_episodes = tv_episode_files::list_needing_probe(&self.pool)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("DB error: {e}")))?;

        for file_id in &unprobed_movies {
            nats_jobs::check_cancelled(&cancel)?;
            let (e, sa, sf) = enqueue_probe(&self.pool, &self.publisher, *file_id, "movie").await;
            enqueued += e;
            skipped_active += sa;
            skipped_failed += sf;
        }
        for file_id in &unprobed_episodes {
            let (e, sa, sf) = enqueue_probe(&self.pool, &self.publisher, *file_id, "episode").await;
            enqueued += e;
            skipped_active += sa;
            skipped_failed += sf;
        }

        // Already-probed files missing keyframes go straight to media_extract
        let extract_movies = movie_files::list_needing_extract(&self.pool)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("DB error: {e}")))?;
        let extract_episodes = tv_episode_files::list_needing_extract(&self.pool)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("DB error: {e}")))?;

        for file_id in &extract_movies {
            let (e, sa, sf) = enqueue_extract(&self.pool, &self.publisher, *file_id, "movie").await;
            enqueued += e;
            skipped_active += sa;
            skipped_failed += sf;
        }
        for file_id in &extract_episodes {
            let (e, sa, sf) =
                enqueue_extract(&self.pool, &self.publisher, *file_id, "episode").await;
            enqueued += e;
            skipped_active += sa;
            skipped_failed += sf;
        }

        // Files extracted before their subtitle text was read get just that part.
        let codecs: Vec<String> = TEXT_CODECS.iter().map(|c| c.to_string()).collect();
        let unchecked_subs = subtitle_tracks::list_files_needing_text_check(
            &self.pool,
            &codecs,
            SUBTITLE_CHECKS_PER_RUN,
        )
        .await
        .map_err(|e| JobError::ExecutionFailed(format!("DB error: {e}")))?;
        for (kind, file_id) in &unchecked_subs {
            nats_jobs::check_cancelled(&cancel)?;
            if extract_movies.contains(file_id) || extract_episodes.contains(file_id) {
                continue;
            }
            let (e, sa, sf) = enqueue_extract(&self.pool, &self.publisher, *file_id, kind).await;
            enqueued += e;
            skipped_active += sa;
            skipped_failed += sf;
        }

        let probe_found = unprobed_movies.len() + unprobed_episodes.len();
        let extract_found = extract_movies.len() + extract_episodes.len();

        info!(
            unprobed = probe_found,
            missing_keyframes = extract_found,
            unchecked_subtitles = unchecked_subs.len(),
            enqueued,
            skipped_active,
            skipped_failed,
            "Media backfill check complete"
        );

        Ok(json!({
            "unprobed_found": probe_found,
            "missing_keyframes_found": extract_found,
            "unchecked_subtitles_found": unchecked_subs.len(),
            "enqueued": enqueued,
            "skipped_already_active": skipped_active,
            "skipped_failed": skipped_failed,
        }))
    }
}

/// Returns (enqueued, skipped_active, skipped_failed).
async fn enqueue_probe(
    pool: &PgPool,
    publisher: &Publisher,
    file_id: Uuid,
    media_type: &str,
) -> (usize, usize, usize) {
    if let Ok(true) =
        kobbler_db::queue::has_active_job(pool, "media_probe", "file_id", &file_id.to_string())
            .await
    {
        return (0, 1, 0);
    }
    if kobbler_db::queue::recent_failure_count(
        pool,
        "media_probe",
        "file_id",
        &file_id.to_string(),
        24,
    )
    .await
    .unwrap_or(0)
        >= 3
    {
        return (0, 0, 1);
    }
    let payload = MediaProbePayload {
        file_id,
        media_type: media_type.to_string(),
    };
    let context = kobbler_db::queue::JobContext::new("Media backfill: probe");
    match kobbler_db::queue::enqueue_routine(
        pool,
        publisher,
        "media_probe",
        serde_json::to_value(&payload).unwrap(),
        context,
    )
    .await
    {
        Ok(_) => (1, 0, 0),
        Err(e) => {
            tracing::warn!(error = %e, file_id = %file_id, "Failed to enqueue media_probe backfill");
            (0, 0, 0)
        }
    }
}

/// Returns (enqueued, skipped_active, skipped_failed).
async fn enqueue_extract(
    pool: &PgPool,
    publisher: &Publisher,
    file_id: Uuid,
    media_type: &str,
) -> (usize, usize, usize) {
    if let Ok(true) =
        kobbler_db::queue::has_active_job(pool, "media_extract", "file_id", &file_id.to_string())
            .await
    {
        return (0, 1, 0);
    }
    if kobbler_db::queue::recent_failure_count(
        pool,
        "media_extract",
        "file_id",
        &file_id.to_string(),
        24,
    )
    .await
    .unwrap_or(0)
        >= 3
    {
        return (0, 0, 1);
    }
    let payload = MediaExtractPayload {
        file_id,
        media_type: media_type.to_string(),
    };
    let context = kobbler_db::queue::JobContext::new("Media backfill: extract");
    match kobbler_db::queue::enqueue_routine(
        pool,
        publisher,
        "media_extract",
        serde_json::to_value(&payload).unwrap(),
        context,
    )
    .await
    {
        Ok(_) => (1, 0, 0),
        Err(e) => {
            tracing::warn!(error = %e, file_id = %file_id, "Failed to enqueue media_extract backfill");
            (0, 0, 0)
        }
    }
}

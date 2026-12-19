//! Daily reconcile of movie wants against Kobload. A wanted film without a
//! file is sent again when Kobload holds no pattern for it, has not yet
//! answered or holds an old length or home release date (the release-date
//! guard in `movie_want` decides whether it searches yet). With Kobload's
//! pattern list in hand it also settles a status Kobload no longer backs and drops a pattern nothing
//! wants, including an upgrade watch whose file is gone.

use async_trait::async_trait;
use kobbler_acquire::wanted::movie_sync;
use kobbler_acquire::wanted::movie_sync::should_have_pattern;
use kobbler_acquire::wanted::want_sync::{is_active, kobload_wants, still_unanswered};
use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobError, JobResult};
use kobbler_db::repositories::movies;
use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::info;
use uuid::Uuid;

pub struct MovieWantCheckHandler {
    pool: PgPool,
    runtime_config: RuntimeConfigManager,
    nats_publisher: Publisher,
}

impl MovieWantCheckHandler {
    pub fn new(
        pool: PgPool,
        runtime_config: RuntimeConfigManager,
        nats_publisher: Publisher,
    ) -> Self {
        Self {
            pool,
            runtime_config,
            nats_publisher,
        }
    }
}

#[async_trait]
impl JobHandler for MovieWantCheckHandler {
    fn job_type(&self) -> &'static str {
        "movie_want_check"
    }

    fn max_concurrent(&self) -> usize {
        1
    }

    async fn execute(
        &self,
        job_id: Uuid,
        _payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        info!(job_id = %job_id, "Running movie want check");

        let patterns = kobload_wants(&self.runtime_config).await;
        let pattern_ids: Vec<Uuid> = patterns.iter().flat_map(|p| p.keys().copied()).collect();
        let rows = movies::want_sync_rows(&self.pool, &pattern_ids)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("Failed to query movie wants: {e}")))?;

        let (mut resent, mut settled, mut dropped) = (0, 0, 0);
        for row in &rows {
            nats_jobs::check_cancelled(&cancel)?;
            let active = is_active(&row.want_status);
            let pattern = patterns.as_ref().and_then(|p| p.get(&row.id));
            let has_pattern = pattern.is_some();
            if active && !row.has_file {
                let outdated = match pattern {
                    Some(Some(sent)) => movie_sync::listing_changed(&self.pool, row.id, sent).await,
                    _ => false,
                };
                if still_unanswered(&row.want_status) || !has_pattern || outdated {
                    resent += usize::from(
                        movie_sync::queue_want(&self.pool, &self.nats_publisher, row.id).await,
                    );
                }
                continue;
            }
            if patterns.is_none() {
                continue;
            }
            if has_pattern && !should_have_pattern(&row.want_status, row.has_file) {
                movie_sync::drop_pattern(&self.nats_publisher, row.id).await;
                dropped += 1;
            }
            let backed = has_pattern && should_have_pattern(&row.want_status, row.has_file);
            if active && row.want_status != "wanted" && !backed
                || row.want_status == "imported" && !row.has_file
            {
                movies::set_want_status(&self.pool, row.id, "none")
                    .await
                    .map_err(|e| JobError::ExecutionFailed(e.to_string()))?;
                settled += 1;
            }
        }

        info!(resent, settled, dropped, "Movie want check complete");
        Ok(json!({ "resent": resent, "settled": settled, "patterns_dropped": dropped }))
    }
}

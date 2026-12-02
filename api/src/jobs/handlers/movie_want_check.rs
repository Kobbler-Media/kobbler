//! Daily reconcile of movie wants against Kobload. Every wanted film without
//! a file gets its want re-sent (the release-date guard in `movie_want`
//! decides whether it searches yet). With Kobload's pattern list in hand it
//! also settles a status Kobload no longer backs and drops a pattern nothing
//! wants, including an upgrade watch whose file is gone.

use std::collections::HashSet;

use crate::jobs::worker::JobHandler;
use crate::jobs::{JobError, JobResult};
use crate::repositories::movies;
use crate::routes::helpers::build_kobload_client;
use crate::runtime_config::RuntimeConfigManager;
use crate::wanted::SOURCE_SYSTEM;
use crate::wanted::movie_sync::{self, is_active, should_have_pattern};
use async_trait::async_trait;
use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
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

    /// `None` when Kobload cannot be listed; the check then only re-sends wants.
    async fn kobload_movie_patterns(&self) -> Option<HashSet<Uuid>> {
        let client = build_kobload_client(&self.runtime_config.get().await).ok()?;
        match client.list_watch_patterns(Some(SOURCE_SYSTEM)).await {
            Ok(patterns) => Some(
                patterns
                    .iter()
                    .filter_map(|p| p.source_id.parse().ok())
                    .collect(),
            ),
            Err(e) => {
                warn!(error = %e, "Failed to list Kobload patterns for the movie want check");
                None
            }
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

        let patterns = self.kobload_movie_patterns().await;
        let pattern_ids: Vec<Uuid> = patterns.iter().flatten().copied().collect();
        let rows = movies::want_sync_rows(&self.pool, &pattern_ids)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("Failed to query movie wants: {e}")))?;

        let (mut resent, mut settled, mut dropped) = (0, 0, 0);
        for row in &rows {
            nats_jobs::check_cancelled(&cancel)?;
            let active = is_active(&row.want_status);
            if active && !row.has_file {
                resent += usize::from(
                    movie_sync::queue_want(&self.pool, &self.nats_publisher, row.id).await,
                );
                continue;
            }
            let Some(patterns) = &patterns else { continue };
            let has_pattern = patterns.contains(&row.id);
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

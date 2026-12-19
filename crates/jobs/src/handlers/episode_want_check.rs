//! Daily reconcile of TV and sport episode wants against Kobload, the episode
//! counterpart of `movie_want_check`: fileless wanted episodes are re-sent,
//! patterns nothing wants are dropped, and statuses Kobload no longer backs
//! settle to none.

use async_trait::async_trait;
use kobbler_acquire::wanted::episode_sync;
use kobbler_acquire::wanted::want_sync::kobload_source_ids;
use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobError, JobResult};
use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::info;
use uuid::Uuid;

pub struct EpisodeWantCheckHandler {
    pool: PgPool,
    runtime_config: RuntimeConfigManager,
    nats_publisher: Publisher,
}

impl EpisodeWantCheckHandler {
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
impl JobHandler for EpisodeWantCheckHandler {
    fn job_type(&self) -> &'static str {
        "episode_want_check"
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
        info!(job_id = %job_id, "Running episode want check");
        nats_jobs::check_cancelled(&cancel)?;
        let patterns = kobload_source_ids(&self.runtime_config).await;
        let outcome = episode_sync::check(&self.pool, &self.nats_publisher, patterns.as_ref())
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("Episode want check failed: {e}")))?;
        info!(
            resent = outcome.resent,
            dropped = outcome.dropped,
            settled = outcome.settled.len(),
            "Episode want check complete"
        );
        Ok(json!({
            "seasons_resent": outcome.resent,
            "patterns_dropped": outcome.dropped,
            "settled": outcome.settled.len(),
        }))
    }
}

//! Up Next holds back a debrid episode that came out after the viewer caught up until it is
//! downloaded, so this keeps looking for a cached release of it, downloads it ahead, and tells
//! the viewer once it is there however it got there.

use async_trait::async_trait;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use kobbler_acquire::kobload::build_kobload_client;
use kobbler_app::download_ahead;
use kobbler_app::download_ahead::DOWNLOAD_AHEAD_JOB;
use kobbler_app::state::AppState;
use kobbler_app::stream_ready;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::dashboard::NEW_EPISODE_WAIT_DAYS;
use kobbler_db::repositories::debrid_new_episodes;

pub const NEW_EPISODE_WATCH_JOB: &str = "debrid_new_episode_watch";

/// As long as Up Next keeps a show without a watch.
const HOLD_DAYS: i64 = 14;

pub struct DebridNewEpisodeWatchHandler {
    state: AppState,
}

impl DebridNewEpisodeWatchHandler {
    pub fn new(state: AppState) -> Self {
        Self { state }
    }
}

#[async_trait]
impl JobHandler for DebridNewEpisodeWatchHandler {
    fn job_type(&self) -> &'static str {
        NEW_EPISODE_WATCH_JOB
    }

    async fn execute(
        &self,
        _job_id: Uuid,
        _payload: Value,
        _cancel: CancellationToken,
    ) -> JobResult<Value> {
        let state = &self.state;
        let runtime = state.runtime_config.get().await;
        if build_kobload_client(&runtime).is_err() {
            return Ok(json!({ "skipped": "kobload not configured" }));
        }
        let due = debrid_new_episodes::due(&state.pool, DOWNLOAD_AHEAD_JOB, NEW_EPISODE_WAIT_DAYS)
            .await?;
        for d in &due {
            download_ahead::queue(state, d.user_id, d.episode_id, Some(HOLD_DAYS)).await;
        }
        stream_ready::announce_new_episodes(state).await;
        Ok(json!({ "queued": due.len() }))
    }
}

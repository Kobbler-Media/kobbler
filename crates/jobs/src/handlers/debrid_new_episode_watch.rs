//! Up Next offers an episode without a library file only once it is downloaded, so this keeps
//! looking for a cached release of the one each viewer is up to, downloads it ahead, keeps it
//! until they get to it, and tells them of a new one once it is there however it got there.

use async_trait::async_trait;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use kobbler_acquire::kobload::build_kobload_client;
use kobbler_app::download_ahead;
use kobbler_app::state::AppState;
use kobbler_app::stream_ready;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::{debrid_cache_files, debrid_new_episodes};

pub const NEW_EPISODE_WATCH_JOB: &str = "debrid_new_episode_watch";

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
        let queued = download_ahead::fetch_awaited(state).await?;
        let waiting = debrid_new_episodes::waiting_on_disk(&state.pool).await?;
        let until =
            time::OffsetDateTime::now_utc() + time::Duration::days(download_ahead::HOLD_DAYS);
        debrid_cache_files::hold_episodes_until(&state.pool, &waiting, until).await?;
        stream_ready::announce_new_episodes(state).await;
        Ok(json!({ "queued": queued }))
    }
}

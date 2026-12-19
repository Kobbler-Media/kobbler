//! Searches the next episode while the current one plays, so kobload probes and warms its
//! top streams before the viewer gets there. The request is built exactly as the viewer's
//! own search will be, which is what lets that search hit kobload's caches.

use async_trait::async_trait;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use kobbler_acquire::kobload::build_kobload_client;
use kobbler_app::debrid_outcomes::PREWARM_JOB;
use kobbler_app::playback::stream_search_request;
use kobbler_app::playback::stream_search_request::SearchTarget;
use kobbler_app::state::AppState;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobError, JobResult};

#[derive(Deserialize)]
struct Payload {
    user_id: Uuid,
    episode_id: Uuid,
}

pub struct DebridPrewarmHandler {
    state: AppState,
}

impl DebridPrewarmHandler {
    pub fn new(state: AppState) -> Self {
        Self { state }
    }
}

#[async_trait]
impl JobHandler for DebridPrewarmHandler {
    fn job_type(&self) -> &'static str {
        PREWARM_JOB
    }

    fn max_concurrent(&self) -> usize {
        2
    }

    async fn execute(
        &self,
        _job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        nats_jobs::check_cancelled(&cancel)?;
        let payload: Payload = serde_json::from_value(payload)?;
        let episode_id = payload.episode_id;

        let request = stream_search_request::prepare(
            &self.state,
            payload.user_id,
            &SearchTarget::Episode(episode_id),
            None,
        )
        .await
        .map_err(|_| JobError::ExecutionFailed(format!("episode {episode_id} not found")))?
        .request;

        let runtime = self.state.runtime_config.get().await;
        let client =
            build_kobload_client(&runtime).map_err(|(_, msg)| JobError::ExecutionFailed(msg))?;
        let response = client
            .stream_search(&request)
            .await
            .map_err(|e| JobError::retryable(e.to_string()))?;
        // `retry_due` holds a `skipped` result for the shorter interval of a fresh air date.
        if response.options.is_empty() {
            return Ok(json!({ "episode_id": episode_id, "skipped": "no options" }));
        }
        Ok(json!({ "episode_id": episode_id, "options": response.options.len() }))
    }
}

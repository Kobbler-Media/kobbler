//! Keeps the release dates of films someone waits for current. Up Next offers a watchlisted film
//! without a library file only once it is downloaded, so this also keeps looking for a cached
//! release of each, downloads it ahead, keeps it until they get to it, and tells them of one that
//! came out since they listed it.

use async_trait::async_trait;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use kobbler_acquire::kobload::build_kobload_client;
use kobbler_app::state::AppState;
use kobbler_app::{download_ahead, stream_ready};
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::film_releases;
use kobbler_metadata::enrich::release_dates::refresh_release_dates;

pub const FILM_RELEASE_WATCH_JOB: &str = "film_release_watch";

pub struct FilmReleaseWatchHandler {
    state: AppState,
}

impl FilmReleaseWatchHandler {
    pub fn new(state: AppState) -> Self {
        Self { state }
    }
}

#[async_trait]
impl JobHandler for FilmReleaseWatchHandler {
    fn job_type(&self) -> &'static str {
        FILM_RELEASE_WATCH_JOB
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
        let state = &self.state;
        let due = film_releases::dates_due(&state.pool).await?;
        for &movie_id in &due {
            nats_jobs::check_cancelled(&cancel)?;
            refresh_release_dates(&state.pool, movie_id).await?;
        }
        if build_kobload_client(&state.runtime_config.get().await).is_err() {
            return Ok(json!({ "dates_refreshed": due.len() }));
        }
        let queued = download_ahead::fetch_films(state).await?;
        download_ahead::hold_films(state).await?;
        stream_ready::announce_films(state).await;
        Ok(json!({ "dates_refreshed": due.len(), "queued": queued }))
    }
}

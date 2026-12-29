//! Keeps the release dates of films someone waits for current, and tells whoever put one on
//! their watchlist once it is out at home and there is something to stream.

use async_trait::async_trait;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use tracing::warn;
use uuid::Uuid;

use kobbler_acquire::kobload::{KobloadClient, build_kobload_client};
use kobbler_app::playback::stream_prewarm::warmable;
use kobbler_app::playback::stream_search_request::{self, SearchTarget};
use kobbler_app::state::AppState;
use kobbler_app::stream_ready;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::film_releases;
use kobbler_metadata::enrich::release_dates::refresh_release_dates;

pub struct FilmReleaseWatchHandler {
    state: AppState,
}

impl FilmReleaseWatchHandler {
    pub fn new(state: AppState) -> Self {
        Self { state }
    }

    async fn streams(&self, client: &KobloadClient, user_id: Uuid, movie_id: Uuid) -> bool {
        let target = SearchTarget::Movie(movie_id);
        let Ok(search) = stream_search_request::prepare(&self.state, user_id, &target, None).await
        else {
            return false;
        };
        match client.stream_search(&search.request).await {
            Ok(found) => found.options.iter().any(warmable),
            Err(e) => {
                warn!(%movie_id, error = %e, "could not search for a film that came out");
                false
            }
        }
    }
}

#[async_trait]
impl JobHandler for FilmReleaseWatchHandler {
    fn job_type(&self) -> &'static str {
        "film_release_watch"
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
        let pool = &self.state.pool;
        let due = film_releases::dates_due(pool).await?;
        for &movie_id in &due {
            nats_jobs::check_cancelled(&cancel)?;
            refresh_release_dates(pool, movie_id).await?;
        }

        let runtime = self.state.runtime_config.get().await;
        let Ok(client) = build_kobload_client(&runtime) else {
            return Ok(json!({ "dates_refreshed": due.len() }));
        };
        let mut announced = 0;
        let out = film_releases::out_since_listed(pool).await?;
        for waiting in out.chunk_by(|a, b| a.movie_id == b.movie_id) {
            nats_jobs::check_cancelled(&cancel)?;
            let movie_id = waiting[0].movie_id;
            if self.streams(&client, waiting[0].user_id, movie_id).await {
                let users: Vec<Uuid> = waiting.iter().map(|w| w.user_id).collect();
                stream_ready::announce(&self.state, movie_id, &users).await;
                announced += 1;
            }
        }
        Ok(json!({ "dates_refreshed": due.len(), "announced": announced }))
    }
}

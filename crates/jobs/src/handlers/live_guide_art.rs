use async_trait::async_trait;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::{iptv_channels, programme_art as repo, video_metadata_providers};
use kobbler_livetv::iptv::kind::{self, ChannelKind};
use kobbler_metadata::programme_art;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;

/// Per run, so a first sync of thousands of titles is spread over a few hours and never
/// holds a worker or TMDB for long.
const TITLES_PER_RUN: i64 = 1200;
const PICTURES_PER_RUN: i64 = 2000;

/// Keeps what the guides draw from beside their listings: what each IPTV channel is, which
/// TMDB title a programme is, and the art and colour for it.
pub struct LiveGuideArtHandler {
    pool: PgPool,
}

impl LiveGuideArtHandler {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn match_titles(&self) -> JobResult<usize> {
        let mut titles = repo::guide_titles(&self.pool).await?;
        let always_on = ChannelKind::AlwaysOn.as_str();
        titles.extend(
            iptv_channels::list_of_kind(&self.pool, always_on, None)
                .await?
                .iter()
                .filter_map(|c| kind::always_on_title(&c.name))
                .map(str::to_string),
        );
        let known = repo::known_titles(&self.pool).await?;
        let matches =
            tokio::task::spawn_blocking(move || programme_art::match_titles(&titles, &known))
                .await
                .map_err(|e| kobbler_db::queue::JobError::ExecutionFailed(e.to_string()))?;
        repo::save_matches(&self.pool, &matches).await?;
        let keys: Vec<String> = matches.iter().map(|m| m.title_key.clone()).collect();
        repo::prune_titles(&self.pool, &keys).await?;
        Ok(matches.iter().filter(|m| m.tmdb_id.is_some()).count())
    }
}

#[async_trait]
impl JobHandler for LiveGuideArtHandler {
    fn job_type(&self) -> &'static str {
        "live_guide_art"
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
        let sorted = kind::refresh(&self.pool).await?;
        let matched = self.match_titles().await?;
        nats_jobs::check_cancelled(&cancel)?;

        let http = kobbler_core::http::new_client();
        let tmdb = video_metadata_providers::list_enabled(&self.pool)
            .await?
            .into_iter()
            .find(|p| p.provider_type == "tmdb")
            .map(|p| TmdbProvider::from_config(http.clone(), &p.config));
        let asked = match &tmdb {
            Some(tmdb) => {
                programme_art::fetch_art(&self.pool, tmdb, TITLES_PER_RUN, &cancel).await?
            }
            None => 0,
        };
        let measured =
            programme_art::measure_art(&self.pool, &http, PICTURES_PER_RUN, &cancel).await?;
        repo::prune_tints(&self.pool).await?;
        Ok(json!({
            "channels_sorted": sorted,
            "titles_matched": matched,
            "art_fetched": asked,
            "pictures_measured": measured,
        }))
    }
}

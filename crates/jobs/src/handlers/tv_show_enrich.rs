//! Per-TV-show enrichment job handler.
//!
//! Fetches full metadata from TMDB for a single TV show, including seasons, episodes,
//! cast, crew, and images. Enqueued by media_root_match (on auto-add) and
//! media_root_enrich (catch-up).

use async_trait::async_trait;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobContext, JobError, JobResult};
use kobbler_db::repositories::watchlist;
use kobbler_metadata::enrich::tv_show::enrich_tv_show;
use nats_jobs::Publisher;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
use uuid::Uuid;

/// Payload for tv_show_enrich jobs.
#[derive(Debug, Deserialize, Serialize)]
pub struct TvShowEnrichPayload {
    pub show_id: Uuid,
    /// When true, invalidate provider cache before fetching (manual refresh only).
    #[serde(default)]
    pub invalidate_cache: bool,
}

pub struct TvShowEnrichHandler {
    pool: PgPool,
    nats: Publisher,
    storage_root: String,
    library_events: tokio::sync::broadcast::Sender<kobbler_core::events::LibraryEvent>,
    runtime_config: kobbler_core::runtime_config::RuntimeConfigManager,
}

impl TvShowEnrichHandler {
    pub fn new(
        pool: PgPool,
        nats: Publisher,
        storage_root: String,
        library_events: tokio::sync::broadcast::Sender<kobbler_core::events::LibraryEvent>,
        runtime_config: kobbler_core::runtime_config::RuntimeConfigManager,
    ) -> Self {
        Self {
            pool,
            nats,
            storage_root,
            library_events,
            runtime_config,
        }
    }
}

#[async_trait]
impl JobHandler for TvShowEnrichHandler {
    fn job_type(&self) -> &'static str {
        "tv_show_enrich"
    }

    fn max_concurrent(&self) -> usize {
        self.runtime_config.job_concurrency("tv_show_enrich", 4)
    }

    async fn execute(
        &self,
        job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        let payload: TvShowEnrichPayload = serde_json::from_value(payload)
            .map_err(|e| JobError::ExecutionFailed(format!("Invalid payload: {}", e)))?;
        nats_jobs::check_cancelled(&cancel)?;

        info!(job_id = %job_id, show_id = %payload.show_id, "Starting TV show enrichment");

        // Seasons and episodes are committed to Postgres as they are fetched, and a
        // single season the provider will not serve aborts the rest. Indexing only on
        // success is what left shows sitting in the library and absent from search —
        // visible in the UI, invisible to anything reading the index, which is how a
        // request for one season came back offering two others. Say what was written
        // either way; the error still propagates, so the retry is unchanged.
        let enriched = enrich_tv_show(&self.pool, payload.show_id, payload.invalidate_cache).await;
        kobbler_db::images::warm_entity_images(
            &self.pool,
            &self.storage_root,
            "tv_shows",
            payload.show_id,
            kobbler_db::images::SHOW_ART,
        )
        .await;
        let _ = self
            .library_events
            .send(kobbler_core::events::LibraryEvent::tv_show_updated(
                payload.show_id,
            ));

        // The episodes only exist as of a moment ago. A show asked for before it had any
        // — everything added from Discover, where creation and the want are one press —
        // had nothing to apply that want to when it was set. Runs before the error
        // propagates: seasons are committed as they are fetched, so even a partial
        // enrichment has episodes for the standing want to apply to, and a failed
        // TMDB call does not delay the wants until the hourly sweep.
        match kobbler_acquire::auto_want::apply_show_auto_want(
            &self.pool,
            &self.nats,
            payload.show_id,
        )
        .await
        {
            Ok(count) if count > 0 => {
                info!(show_id = %payload.show_id, episodes = count, "Applied the show's standing want after enrichment");
            }
            Err(e) => {
                warn!(show_id = %payload.show_id, error = %e, "Failed to apply auto-want after enrichment");
            }
            _ => {}
        }

        enriched?;

        nats_jobs::check_cancelled(&cancel)?;

        // Mark as enriched so catch-up handler doesn't re-enqueue
        let _ = sqlx::query("UPDATE tv_shows SET enriched_at = NOW() WHERE id = $1")
            .bind(payload.show_id)
            .execute(&self.pool)
            .await;

        // Write sidecars (fast, local file writes)
        kobbler_metadata::sidecar::write_back::write_tvshow_sidecars(&self.pool, payload.show_id)
            .await;

        // Enqueue image download as separate job so metadata appears in UI immediately
        let display =
            kobbler_db::queue::fetch_job_display(&self.pool, "tv_show", payload.show_id).await;
        let img_context = JobContext::for_entity(
            "tv_show",
            payload.show_id,
            "Downloading TV show images".to_string(),
        )
        .with_display_opt(display);
        let _ = kobbler_db::queue::enqueue(
            &self.pool,
            &self.nats,
            "entity_write_images",
            json!({"entity_type": "tv_show", "entity_id": payload.show_id}),
            img_context,
        )
        .await;

        crate::listed::fetch_if_listed(&self.pool, &self.nats, watchlist::SHOW, payload.show_id)
            .await;

        // Broadcast update event for SSE
        let _ = self
            .library_events
            .send(kobbler_core::events::LibraryEvent::tv_show_updated(
                payload.show_id,
            ));

        info!(job_id = %job_id, show_id = %payload.show_id, "TV show enrichment complete");

        Ok(json!({ "show_id": payload.show_id }))
    }
}

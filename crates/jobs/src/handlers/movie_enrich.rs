//! Per-movie enrichment job handler.
//!
//! Fetches full metadata from TMDB for a single movie, including cast, crew, and images.
//! Enqueued by media_root_match (on auto-add) and media_root_enrich (catch-up).

use async_trait::async_trait;
use kobbler_db::images;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobContext, JobError, JobResult};
use kobbler_db::repositories::watchlist;
use kobbler_metadata::enrich::movie::enrich_movie;
use nats_jobs::Publisher;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::info;
use uuid::Uuid;

/// Payload for movie_enrich jobs.
#[derive(Debug, Deserialize, Serialize)]
pub struct MovieEnrichPayload {
    pub movie_id: Uuid,
}

pub struct MovieEnrichHandler {
    pool: PgPool,
    nats: Publisher,
    storage_root: String,
    library_events: tokio::sync::broadcast::Sender<kobbler_core::events::LibraryEvent>,
    runtime_config: kobbler_core::runtime_config::RuntimeConfigManager,
}

impl MovieEnrichHandler {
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
impl JobHandler for MovieEnrichHandler {
    fn job_type(&self) -> &'static str {
        "movie_enrich"
    }

    fn max_concurrent(&self) -> usize {
        self.runtime_config.job_concurrency("movie_enrich", 4)
    }

    async fn execute(
        &self,
        job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        let payload: MovieEnrichPayload = serde_json::from_value(payload)
            .map_err(|e| JobError::ExecutionFailed(format!("Invalid payload: {}", e)))?;
        nats_jobs::check_cancelled(&cancel)?;

        info!(job_id = %job_id, movie_id = %payload.movie_id, "Starting movie enrichment");

        enrich_movie(&self.pool, payload.movie_id, false).await?;
        images::warm_entity_images(
            &self.pool,
            &self.storage_root,
            "movies",
            payload.movie_id,
            images::MOVIE_ART,
        )
        .await;

        nats_jobs::check_cancelled(&cancel)?;

        // Mark as enriched so catch-up handler doesn't re-enqueue
        let _ = sqlx::query("UPDATE movies SET enriched_at = NOW() WHERE id = $1")
            .bind(payload.movie_id)
            .execute(&self.pool)
            .await;

        // Write sidecars (fast, local file writes)
        kobbler_metadata::sidecar::write_back::write_movie_sidecars(&self.pool, payload.movie_id)
            .await;

        // Enqueue image download as separate job so metadata appears in UI immediately
        let display =
            kobbler_db::queue::fetch_job_display(&self.pool, "movie", payload.movie_id).await;
        let img_context = JobContext::for_entity(
            "movie",
            payload.movie_id,
            "Downloading movie images".to_string(),
        )
        .with_display_opt(display);
        let _ = kobbler_db::queue::enqueue(
            &self.pool,
            &self.nats,
            "entity_write_images",
            json!({"entity_type": "movie", "entity_id": payload.movie_id}),
            img_context,
        )
        .await;

        crate::listed::fetch_if_listed(&self.pool, &self.nats, watchlist::MOVIE, payload.movie_id)
            .await;

        // Broadcast update event for SSE
        let _ = self
            .library_events
            .send(kobbler_core::events::LibraryEvent::movie_updated(
                payload.movie_id,
            ));

        info!(job_id = %job_id, movie_id = %payload.movie_id, "Movie enrichment complete");

        Ok(json!({ "movie_id": payload.movie_id }))
    }
}

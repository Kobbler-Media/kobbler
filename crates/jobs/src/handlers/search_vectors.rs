//! Keeps the search indexes' summary and artwork vectors in step with
//! `semantic_search_enabled`.
//!
//! Turning semantic search on embeds every title's summary (text service) and
//! artwork (image service), rewrites the title indexes with `_vectors`, then
//! declares the embedders — in that order, because Meili refuses an embedder while
//! any document lacks its vector. Any embedders already there that are not exactly
//! the current ones (a previous model's, at another width) are removed first, or
//! Meili would reject the new vectors. Turning it off removes the embedders, then
//! rewrites the indexes without vectors. Between those transitions a run only
//! embeds what is new, changed, or from another model.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
use uuid::Uuid;

use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::images;
use kobbler_db::images::{ImageEntry, ImageType};
use kobbler_db::queue::payloads::SEARCH_VECTORS_JOB;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobError, JobResult};
use kobbler_db::repositories::search_embeddings;
use kobbler_db::repositories::search_embeddings::{EmbeddedKind, StaleEmbedding, VectorKind};
use kobbler_media::embedding::{EMBED_MODEL, EmbedTask, EmbeddingClient};
use kobbler_search::search;
use kobbler_search::search::{SearchBackend, semantic};

const EMBED_BATCH: usize = 16;

pub struct SearchVectorsHandler {
    pool: PgPool,
    search: Arc<dyn SearchBackend>,
    runtime_config: RuntimeConfigManager,
    storage_root: String,
}

impl SearchVectorsHandler {
    pub fn new(
        pool: PgPool,
        search: Arc<dyn SearchBackend>,
        runtime_config: RuntimeConfigManager,
        storage_root: String,
    ) -> Self {
        Self {
            pool,
            search,
            runtime_config,
            storage_root,
        }
    }

    async fn reindex_titles(&self) -> JobResult<()> {
        let search = self.search.as_ref();
        search::semantic::reindex_movies(search, &self.pool)
            .await
            .map_err(|e| JobError::retryable(format!("Failed to reindex movies: {e}")))?;
        search::semantic::reindex_tv_shows(search, &self.pool)
            .await
            .map_err(|e| JobError::retryable(format!("Failed to reindex TV shows: {e}")))?;
        search::semantic::reindex_books(search, &self.pool)
            .await
            .map_err(|e| JobError::retryable(format!("Failed to reindex books: {e}")))?;
        Ok(())
    }

    async fn reindex_one(&self, kind: EmbeddedKind, id: Uuid) -> JobResult<()> {
        let search = self.search.as_ref();
        let result = match kind {
            EmbeddedKind::Movie => search::index_movie(search, &self.pool, id).await,
            EmbeddedKind::TvShow => search::index_tv_show(search, &self.pool, id).await,
            EmbeddedKind::Book => search::index_book(search, &self.pool, id).await,
        };
        result.map_err(|e| JobError::retryable(format!("Failed to index {kind:?} {id}: {e}")))
    }

    async fn load_artwork(&self, title: &StaleEmbedding) -> Option<Vec<u8>> {
        let (table, key, image_type) = match title.kind {
            EmbeddedKind::Movie => ("movies", "poster", ImageType::MoviePoster),
            EmbeddedKind::TvShow => ("tv_shows", "poster", ImageType::TvShowPoster),
            EmbeddedKind::Book => {
                return images::load_book_cover(&self.pool, &self.storage_root, title.entity_id)
                    .await;
            }
        };
        let entry: ImageEntry = serde_json::from_str(&title.source).ok()?;
        let image_map = HashMap::from([(key.to_string(), entry)]);
        images::load_entity_image(
            &self.pool,
            &self.storage_root,
            table,
            key,
            image_type,
            title.entity_id,
            &image_map,
        )
        .await
        .map_err(|e| warn!(entity_id = %title.entity_id, error = %e, "Artwork unavailable for embedding"))
        .ok()
    }

    /// Embeds every stale vector and returns the titles that got a new one.
    async fn embed_stale(
        &self,
        client: &EmbeddingClient,
        cancel: &CancellationToken,
    ) -> JobResult<Vec<(EmbeddedKind, Uuid)>> {
        let stale = search_embeddings::stale(&self.pool, EMBED_MODEL)
            .await
            .map_err(|e| JobError::retryable(format!("Failed to list stale vectors: {e}")))?;
        let (posters, descriptions): (Vec<StaleEmbedding>, Vec<StaleEmbedding>) = stale
            .into_iter()
            .partition(|t| t.vector == VectorKind::Poster);
        let mut embedded = Vec::new();

        for batch in descriptions.chunks(EMBED_BATCH) {
            nats_jobs::check_cancelled(cancel)?;
            let texts: Vec<(Option<&str>, &str)> = batch
                .iter()
                .map(|t| (t.title.as_deref(), t.source.as_str()))
                .collect();
            let vectors = client
                .embed_texts(EmbedTask::Document, &texts, None)
                .await
                .map_err(|e| JobError::retryable(format!("summary embedding failed: {e}")))?;
            let titles: Vec<&StaleEmbedding> = batch.iter().collect();
            self.store(titles, vectors, &mut embedded).await?;
        }

        for batch in posters.chunks(EMBED_BATCH) {
            nats_jobs::check_cancelled(cancel)?;
            let mut titles = Vec::with_capacity(batch.len());
            let mut artwork = Vec::with_capacity(batch.len());
            for title in batch {
                if let Some(bytes) = self.load_artwork(title).await {
                    titles.push(title);
                    artwork.push(bytes);
                }
            }
            if artwork.is_empty() {
                continue;
            }
            let vectors = client
                .embed_images(&artwork)
                .await
                .map_err(|e| JobError::retryable(format!("artwork embedding failed: {e}")))?;
            self.store(titles, vectors, &mut embedded).await?;
        }
        Ok(embedded)
    }

    async fn store(
        &self,
        titles: Vec<&StaleEmbedding>,
        vectors: Vec<Vec<f32>>,
        embedded: &mut Vec<(EmbeddedKind, Uuid)>,
    ) -> JobResult<()> {
        if vectors.len() != titles.len() {
            return Err(JobError::retryable(format!(
                "the embedding service returned {} vectors for {} inputs",
                vectors.len(),
                titles.len()
            )));
        }
        for (title, vector) in titles.into_iter().zip(vectors) {
            if vector.len() != semantic::DIMENSIONS {
                return Err(JobError::ExecutionFailed(format!(
                    "the embedding service returned a {}-dimensional vector, expected {}",
                    vector.len(),
                    semantic::DIMENSIONS
                )));
            }
            let stored = search_embeddings::upsert(
                &self.pool,
                title.kind,
                title.entity_id,
                title.vector,
                EMBED_MODEL,
                &vector,
            )
            .await
            .map_err(|e| JobError::retryable(format!("Failed to store vector: {e}")))?;
            if stored && !embedded.contains(&(title.kind, title.entity_id)) {
                embedded.push((title.kind, title.entity_id));
            }
        }
        Ok(())
    }
}

#[async_trait]
impl JobHandler for SearchVectorsHandler {
    fn job_type(&self) -> &'static str {
        SEARCH_VECTORS_JOB
    }

    async fn execute(
        &self,
        job_id: Uuid,
        _payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        if !self.search.supports_semantic() {
            return Ok(json!({"skipped": "the search backend has no vector store"}));
        }
        let config = self.runtime_config.get().await;
        let enabled = config.semantic_search_enabled;
        self.search.set_semantic_enabled(enabled);
        let configured = self
            .search
            .embedders_configured()
            .await
            .map_err(|e| JobError::retryable(format!("Failed to read embedders: {e}")))?;

        if !enabled {
            let present = self
                .search
                .has_embedders()
                .await
                .map_err(|e| JobError::retryable(format!("Failed to read embedders: {e}")))?;
            if !present {
                return Ok(json!({"enabled": false, "changed": false}));
            }
            self.search
                .apply_embedders(false)
                .await
                .map_err(|e| JobError::retryable(e.to_string()))?;
            self.reindex_titles().await?;
            info!(job_id = %job_id, "Semantic search turned off; vectors removed");
            return Ok(json!({"enabled": false, "changed": true}));
        }

        let client = EmbeddingClient::from_config(&config).ok_or_else(|| {
            JobError::ExecutionFailed(
                "semantic search is on but no embedding service is configured".to_string(),
            )
        })?;

        let pruned = search_embeddings::prune(&self.pool)
            .await
            .map_err(|e| JobError::retryable(format!("Failed to prune vectors: {e}")))?;
        let embedded = self.embed_stale(&client, &cancel).await?;

        if configured {
            let mut done: HashSet<(EmbeddedKind, Uuid)> = HashSet::new();
            for (kind, id) in pruned
                .iter()
                .map(|t| (t.kind, t.entity_id))
                .chain(embedded.iter().copied())
            {
                if done.insert((kind, id)) {
                    self.reindex_one(kind, id).await?;
                }
            }
        } else {
            // Clear whatever embedders are there first: a previous model's would
            // reject documents carrying vectors of the new width.
            self.search
                .apply_embedders(false)
                .await
                .map_err(|e| JobError::retryable(e.to_string()))?;
            self.reindex_titles().await?;
            self.search
                .apply_embedders(true)
                .await
                .map_err(|e| JobError::retryable(e.to_string()))?;
        }

        info!(
            job_id = %job_id,
            embedded = embedded.len(),
            pruned = pruned.len(),
            reconfigured = !configured,
            "Search vectors up to date"
        );
        Ok(json!({
            "enabled": true,
            "changed": !configured,
            "embedded": embedded.len(),
            "pruned": pruned.len(),
        }))
    }
}

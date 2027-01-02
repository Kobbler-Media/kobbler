//! Search index job handler for indexing entities to search backends.

use async_trait::async_trait;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::queue::{JobError, JobResult};
use kobbler_search::search;
use kobbler_search::search::SearchBackend;
use kobbler_search::static_pages::{SearchReindexPayload, get_static_commands, get_static_pages};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};
use uuid::Uuid;

/// Payload for search_index jobs.
#[derive(Debug, Deserialize, Serialize)]
pub struct SearchIndexPayload {
    /// Type of entity to index: "book", "author", or "series"
    pub entity_type: String,
    /// ID of the entity to index
    pub entity_id: Uuid,
}

pub struct SearchIndexHandler {
    pool: PgPool,
    search: Arc<dyn SearchBackend>,
}

impl SearchIndexHandler {
    pub fn new(pool: PgPool, search: Arc<dyn SearchBackend>) -> Self {
        Self { pool, search }
    }
}

#[async_trait]
impl JobHandler for SearchIndexHandler {
    fn job_type(&self) -> &'static str {
        "search_index"
    }

    async fn execute(
        &self,
        job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        let payload: SearchIndexPayload = serde_json::from_value(payload)
            .map_err(|e| JobError::ExecutionFailed(format!("Invalid payload: {}", e)))?;
        nats_jobs::check_cancelled(&cancel)?;

        info!(
            job_id = %job_id,
            entity_type = %payload.entity_type,
            entity_id = %payload.entity_id,
            "Indexing entity to search backend"
        );

        match payload.entity_type.as_str() {
            "book" => {
                search::index_book(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index book");
                        JobError::retryable(format!("Failed to index book: {}", e))
                    })?;
            }
            "author" => {
                search::index_author(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index author");
                        JobError::retryable(format!("Failed to index author: {}", e))
                    })?;
            }
            "series" => {
                search::index_series(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index series");
                        JobError::retryable(format!("Failed to index series: {}", e))
                    })?;
            }
            "movie" => {
                search::index_movie(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index movie");
                        JobError::retryable(format!("Failed to index movie: {}", e))
                    })?;
            }
            "tv_show" => {
                search::index_tv_show(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index TV show");
                        JobError::retryable(format!("Failed to index TV show: {}", e))
                    })?;
            }
            "tv_show_children" => {
                let (seasons, episodes) = search::index_tv_show_children(
                    self.search.as_ref(),
                    &self.pool,
                    payload.entity_id,
                )
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to index TV show seasons and episodes");
                    JobError::retryable(format!(
                        "Failed to index TV show seasons and episodes: {}",
                        e
                    ))
                })?;
                info!(seasons, episodes, "Indexed TV show seasons and episodes");
            }
            "tv_season" => {
                search::index_tv_season(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index TV season");
                        JobError::retryable(format!("Failed to index TV season: {}", e))
                    })?;
            }
            "tv_episode" => {
                search::index_tv_episode(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index TV episode");
                        JobError::retryable(format!("Failed to index TV episode: {}", e))
                    })?;
            }
            "person" => {
                search::index_person(self.search.as_ref(), &self.pool, payload.entity_id)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to index person");
                        JobError::retryable(format!("Failed to index person: {}", e))
                    })?;
            }
            other => {
                return Err(JobError::ExecutionFailed(format!(
                    "Unknown entity type: {}",
                    other
                )));
            }
        }

        Ok(json!({
            "indexed": true,
            "entity_type": payload.entity_type,
            "entity_id": payload.entity_id
        }))
    }
}

pub(super) async fn index_known_titles(
    search: &dyn SearchBackend,
    pool: &PgPool,
) -> JobResult<usize> {
    search::reindex_known_titles(search, pool)
        .await
        .map_err(|e| {
            error!(error = %e, "Failed to reindex known titles");
            JobError::retryable(format!("Failed to reindex known titles: {e}"))
        })
}

pub struct SearchReindexHandler {
    pool: PgPool,
    search: Arc<dyn SearchBackend>,
}

impl SearchReindexHandler {
    pub fn new(pool: PgPool, search: Arc<dyn SearchBackend>) -> Self {
        Self { pool, search }
    }
}

#[async_trait]
impl JobHandler for SearchReindexHandler {
    fn job_type(&self) -> &'static str {
        "search_reindex"
    }

    async fn execute(
        &self,
        job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        let payload: SearchReindexPayload = serde_json::from_value(payload).unwrap_or_default();
        nats_jobs::check_cancelled(&cancel)?;

        info!(job_id = %job_id, "Starting full search reindex");

        let should_index_all = payload.entity_types.is_none();
        let types = payload.entity_types.unwrap_or_default();

        let mut books_count = 0usize;
        let mut authors_count = 0usize;
        let mut series_count = 0usize;
        let mut genres_count = 0usize;
        let mut movies_count = 0usize;
        let mut tv_shows_count = 0usize;
        let mut tv_seasons_count = 0usize;
        let mut tv_episodes_count = 0usize;
        let mut people_count = 0usize;
        let mut media_root_files_count = 0usize;

        // Reindex books
        if should_index_all || types.iter().any(|t| t == "book" || t == "books") {
            books_count = search::semantic::reindex_books(self.search.as_ref(), &self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex books");
                    JobError::retryable(format!("Failed to reindex books: {}", e))
                })?;
            info!(count = books_count, "Reindexed books");
        }

        // Reindex authors
        if should_index_all || types.iter().any(|t| t == "author" || t == "authors") {
            let docs = search::fetch_all_author_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch authors for reindex");
                    JobError::retryable(format!("Failed to fetch authors: {}", e))
                })?;

            authors_count = self.search.reindex_all_authors(docs).await.map_err(|e| {
                error!(error = %e, "Failed to reindex authors");
                JobError::retryable(format!("Failed to reindex authors: {}", e))
            })?;
            info!(count = authors_count, "Reindexed authors");
        }

        // Reindex series
        if should_index_all || types.iter().any(|t| t == "series") {
            let docs = search::fetch_all_series_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch series for reindex");
                    JobError::retryable(format!("Failed to fetch series: {}", e))
                })?;

            series_count = self.search.reindex_all_series(docs).await.map_err(|e| {
                error!(error = %e, "Failed to reindex series");
                JobError::retryable(format!("Failed to reindex series: {}", e))
            })?;
            info!(count = series_count, "Reindexed series");
        }

        // Reindex genres
        if should_index_all || types.iter().any(|t| t == "genre" || t == "genres") {
            let docs = search::fetch_all_genre_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch genres for reindex");
                    JobError::retryable(format!("Failed to fetch genres: {}", e))
                })?;

            genres_count = self.search.reindex_all_genres(docs).await.map_err(|e| {
                error!(error = %e, "Failed to reindex genres");
                JobError::retryable(format!("Failed to reindex genres: {}", e))
            })?;
            info!(count = genres_count, "Reindexed genres");
        }

        // Reindex movies
        if should_index_all || types.iter().any(|t| t == "movie" || t == "movies") {
            movies_count = search::semantic::reindex_movies(self.search.as_ref(), &self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex movies");
                    JobError::retryable(format!("Failed to reindex movies: {}", e))
                })?;
            info!(count = movies_count, "Reindexed movies");
        }

        // Reindex TV shows
        if should_index_all || types.iter().any(|t| t == "tv_show" || t == "tv_shows") {
            tv_shows_count = search::semantic::reindex_tv_shows(self.search.as_ref(), &self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex TV shows");
                    JobError::retryable(format!("Failed to reindex TV shows: {}", e))
                })?;
            info!(count = tv_shows_count, "Reindexed TV shows");
        }

        // Reindex TV seasons
        if should_index_all || types.iter().any(|t| t == "tv_season" || t == "tv_seasons") {
            let docs = search::fetch_all_tv_season_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch TV seasons for reindex");
                    JobError::retryable(format!("Failed to fetch TV seasons: {}", e))
                })?;

            tv_seasons_count = self
                .search
                .reindex_all_tv_seasons(docs)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex TV seasons");
                    JobError::retryable(format!("Failed to reindex TV seasons: {}", e))
                })?;
            info!(count = tv_seasons_count, "Reindexed TV seasons");
        }

        // Reindex TV episodes
        if should_index_all
            || types
                .iter()
                .any(|t| t == "tv_episode" || t == "tv_episodes")
        {
            let docs = search::fetch_all_tv_episode_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch TV episodes for reindex");
                    JobError::retryable(format!("Failed to fetch TV episodes: {}", e))
                })?;

            tv_episodes_count = self
                .search
                .reindex_all_tv_episodes(docs)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex TV episodes");
                    JobError::retryable(format!("Failed to reindex TV episodes: {}", e))
                })?;
            info!(count = tv_episodes_count, "Reindexed TV episodes");
        }

        // Reindex people
        if should_index_all || types.iter().any(|t| t == "person" || t == "people") {
            let docs = search::fetch_all_people_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch people for reindex");
                    JobError::retryable(format!("Failed to fetch people: {}", e))
                })?;

            people_count = self.search.reindex_all_people(docs).await.map_err(|e| {
                error!(error = %e, "Failed to reindex people");
                JobError::retryable(format!("Failed to reindex people: {}", e))
            })?;
            info!(count = people_count, "Reindexed people");
        }

        let mut known_titles_count = 0usize;
        if should_index_all || types.iter().any(|t| t == "known_titles") {
            known_titles_count = index_known_titles(self.search.as_ref(), &self.pool).await?;
        }

        // Reindex media root files
        if should_index_all
            || types
                .iter()
                .any(|t| t == "media_root_file" || t == "media_root_files")
        {
            let docs = search::fetch_all_media_root_file_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch media root files for reindex");
                    JobError::retryable(format!("Failed to fetch media root files: {}", e))
                })?;

            media_root_files_count = self
                .search
                .reindex_all_media_root_files(docs)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex media root files");
                    JobError::retryable(format!("Failed to reindex media root files: {}", e))
                })?;
            info!(count = media_root_files_count, "Reindexed media root files");
        }

        // Reindex IPTV channels
        let mut iptv_channels_count = 0usize;
        if should_index_all
            || types
                .iter()
                .any(|t| t == "iptv_channel" || t == "iptv_channels")
        {
            let docs = search::fetch_all_iptv_channel_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch IPTV channels for reindex");
                    JobError::retryable(format!("Failed to fetch IPTV channels: {}", e))
                })?;
            iptv_channels_count =
                self.search
                    .reindex_all_iptv_channels(docs)
                    .await
                    .map_err(|e| {
                        error!(error = %e, "Failed to reindex IPTV channels");
                        JobError::retryable(format!("Failed to reindex IPTV channels: {}", e))
                    })?;
        }

        // Reindex IPTV EPG
        let mut iptv_epg_count = 0usize;
        if should_index_all
            || types
                .iter()
                .any(|t| t == "iptv_epg" || t == "iptv_channels")
        {
            iptv_epg_count = search::reindex_iptv_epg(self.search.as_ref(), &self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex IPTV EPG");
                    JobError::retryable(format!("Failed to reindex IPTV EPG: {}", e))
                })?;
        }

        // Reindex Live TV channels
        let mut livetv_channels_count = 0usize;
        if should_index_all
            || types
                .iter()
                .any(|t| t == "livetv_channel" || t == "livetv_channels")
        {
            let docs = search::fetch_all_livetv_channel_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch Live TV channels for reindex");
                    JobError::retryable(format!("Failed to fetch Live TV channels: {}", e))
                })?;
            livetv_channels_count = self
                .search
                .reindex_all_livetv_channels(docs)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex Live TV channels");
                    JobError::retryable(format!("Failed to reindex Live TV channels: {}", e))
                })?;
        }

        // Reindex Live TV guide
        let mut livetv_guide_count = 0usize;
        if should_index_all
            || types
                .iter()
                .any(|t| t == "livetv_guide" || t == "livetv_channels")
        {
            let docs = search::fetch_all_livetv_guide_docs(&self.pool)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to fetch Live TV guide for reindex");
                    JobError::retryable(format!("Failed to fetch Live TV guide: {}", e))
                })?;
            livetv_guide_count = self
                .search
                .reindex_all_livetv_guide(docs)
                .await
                .map_err(|e| {
                    error!(error = %e, "Failed to reindex Live TV guide");
                    JobError::retryable(format!("Failed to reindex Live TV guide: {}", e))
                })?;
        }

        // Reindex transcript segments (audio transcripts + ebook text)
        // Only when explicitly requested — transcripts are expensive and rarely change
        let mut transcript_books_count = 0usize;
        if types
            .iter()
            .any(|t| t == "transcript" || t == "transcripts")
        {
            // Find all books that have audio transcripts or ebook segments
            let book_ids: Vec<uuid::Uuid> = sqlx::query_scalar!(
                r#"
                SELECT DISTINCT af.book_id AS "book_id!"
                FROM audiobook_files af
                WHERE EXISTS (
                    SELECT 1 FROM audiobook_transcripts at WHERE at.audiobook_file_id = af.id
                )
                UNION
                SELECT DISTINCT bf.book_id
                FROM book_files bf
                WHERE EXISTS (
                    SELECT 1 FROM ebook_segments es WHERE es.book_file_id = bf.id
                )
                "#
            )
            .fetch_all(&self.pool)
            .await
            .map_err(|e| {
                error!(error = %e, "Failed to fetch books for transcript reindex");
                JobError::retryable(format!("Failed to fetch transcript books: {}", e))
            })?;

            for book_id in &book_ids {
                if let Err(e) = search::index_transcript_segments_for_book(
                    &self.pool,
                    self.search.as_ref(),
                    *book_id,
                )
                .await
                {
                    warn!(error = %e, book_id = %book_id, "Failed to reindex transcript segments for book");
                } else {
                    transcript_books_count += 1;
                }
            }
            info!(
                count = transcript_books_count,
                "Reindexed transcript segments"
            );
        }

        // Always reindex static content (pages, commands, and settings)
        let pages = get_static_pages();
        let commands = get_static_commands();
        let settings = kobbler_search::settings_catalog::documents().to_vec();
        let pages_count = pages.len();
        let commands_count = commands.len();
        let settings_count = settings.len();

        self.search.reindex_all_pages(pages).await.map_err(|e| {
            error!(error = %e, "Failed to reindex pages");
            JobError::retryable(format!("Failed to reindex pages: {}", e))
        })?;
        info!(count = pages_count, "Reindexed pages");

        self.search
            .reindex_all_commands(commands)
            .await
            .map_err(|e| {
                error!(error = %e, "Failed to reindex commands");
                JobError::retryable(format!("Failed to reindex commands: {}", e))
            })?;
        info!(count = commands_count, "Reindexed commands");

        self.search
            .reindex_all_settings(settings)
            .await
            .map_err(|e| {
                error!(error = %e, "Failed to reindex settings");
                JobError::retryable(format!("Failed to reindex settings: {}", e))
            })?;
        info!(count = settings_count, "Reindexed settings");

        // Record successful reindex: update schema version and timestamp
        if let Err(e) = kobbler_db::repositories::search_meta::set_schema_version(
            &self.pool,
            search::SEARCH_SCHEMA_VERSION,
        )
        .await
        {
            error!(error = %e, "Failed to update search schema version");
        }
        if let Err(e) = kobbler_db::repositories::search_meta::record_reindex(&self.pool).await {
            error!(error = %e, "Failed to record reindex timestamp");
        }

        info!(
            books = books_count,
            authors = authors_count,
            series = series_count,
            genres = genres_count,
            movies = movies_count,
            tv_shows = tv_shows_count,
            tv_seasons = tv_seasons_count,
            tv_episodes = tv_episodes_count,
            people = people_count,
            known_titles = known_titles_count,
            media_root_files = media_root_files_count,
            iptv_channels = iptv_channels_count,
            iptv_epg = iptv_epg_count,
            livetv_channels = livetv_channels_count,
            livetv_guide = livetv_guide_count,
            transcript_books = transcript_books_count,
            pages = pages_count,
            commands = commands_count,
            settings = settings_count,
            schema_version = search::SEARCH_SCHEMA_VERSION,
            "Full search reindex completed"
        );

        Ok(json!({
            "reindexed": true,
            "books_count": books_count,
            "authors_count": authors_count,
            "series_count": series_count,
            "genres_count": genres_count,
            "movies_count": movies_count,
            "tv_shows_count": tv_shows_count,
            "tv_seasons_count": tv_seasons_count,
            "tv_episodes_count": tv_episodes_count,
            "people_count": people_count,
            "known_titles_count": known_titles_count,
            "media_root_files_count": media_root_files_count,
            "iptv_channels_count": iptv_channels_count,
            "iptv_epg_count": iptv_epg_count,
            "livetv_channels_count": livetv_channels_count,
            "livetv_guide_count": livetv_guide_count,
            "transcript_books_count": transcript_books_count,
            "pages_count": pages_count,
            "commands_count": commands_count,
            "settings_count": settings_count
        }))
    }
}

//! Search index job handler for indexing entities to search backends.

use crate::queue::worker::JobHandler;
use crate::queue::{JobError, JobResult};
use crate::search::{self, CommandDocument, PageDocument, SearchBackend};
use async_trait::async_trait;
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

/// Payload for search_reindex jobs (full rebuild of all indexes).
#[derive(Debug, Deserialize, Serialize, Default)]
pub struct SearchReindexPayload {
    /// Optional: only reindex specific types (default: all)
    #[serde(default)]
    pub entity_types: Option<Vec<String>>,
}

/// Static pages registry for search indexing.
/// Matches web/src/lib/components/CommandPalette/registry.ts
pub fn get_static_pages() -> Vec<PageDocument> {
    vec![
        PageDocument {
            id: "home".to_string(),
            label: "Home".to_string(),
            path: "/".to_string(),
            aliases: vec![
                "home".to_string(),
                "discover".to_string(),
                "find".to_string(),
                "search".to_string(),
            ],
            icon: "home".to_string(),
        },
        PageDocument {
            id: "dashboard".to_string(),
            label: "Dashboard".to_string(),
            path: "/dashboard".to_string(),
            aliases: vec![
                "dashboard".to_string(),
                "activity".to_string(),
                "overview".to_string(),
            ],
            icon: "dashboard".to_string(),
        },
        PageDocument {
            id: "library".to_string(),
            label: "Books".to_string(),
            path: "/library".to_string(),
            aliases: vec!["library".to_string(), "collection".to_string()],
            icon: "books".to_string(),
        },
        PageDocument {
            id: "movies".to_string(),
            label: "Movies".to_string(),
            path: "/movies".to_string(),
            aliases: vec!["film".to_string(), "cinema".to_string()],
            icon: "movies".to_string(),
        },
        PageDocument {
            id: "tv".to_string(),
            label: "TV Shows".to_string(),
            path: "/tv".to_string(),
            aliases: vec![
                "television".to_string(),
                "shows".to_string(),
                "series".to_string(),
            ],
            icon: "tv".to_string(),
        },
        PageDocument {
            id: "series".to_string(),
            label: "Series".to_string(),
            path: "/series".to_string(),
            aliases: vec![],
            icon: "series".to_string(),
        },
        PageDocument {
            id: "authors".to_string(),
            label: "Authors".to_string(),
            path: "/authors".to_string(),
            aliases: vec![],
            icon: "authors".to_string(),
        },
        PageDocument {
            id: "shelves".to_string(),
            label: "Shelves".to_string(),
            path: "/shelves".to_string(),
            aliases: vec!["collections".to_string(), "tags".to_string()],
            icon: "shelves".to_string(),
        },
        PageDocument {
            id: "wanted".to_string(),
            label: "Wanted Books".to_string(),
            path: "/library?ownership=wanted".to_string(),
            aliases: vec![
                "track".to_string(),
                "tracking".to_string(),
                "follow".to_string(),
                "wanted".to_string(),
                "queue".to_string(),
                "monitored".to_string(),
            ],
            icon: "monitored".to_string(),
        },
        PageDocument {
            id: "downloads".to_string(),
            label: "Downloads".to_string(),
            path: "/downloads".to_string(),
            aliases: vec![
                "download".to_string(),
                "active".to_string(),
                "transfer".to_string(),
            ],
            icon: "downloads".to_string(),
        },
        PageDocument {
            id: "ingest".to_string(),
            label: "Ingest Queue".to_string(),
            path: "/ingest-queue".to_string(),
            aliases: vec![
                "import".to_string(),
                "upload".to_string(),
                "add".to_string(),
            ],
            icon: "ingest".to_string(),
        },
        PageDocument {
            id: "activity".to_string(),
            label: "Activity Logs".to_string(),
            path: "/activity".to_string(),
            aliases: vec!["logs".to_string(), "history".to_string()],
            icon: "logs".to_string(),
        },
        PageDocument {
            id: "proxy".to_string(),
            label: "Proxy Logs".to_string(),
            path: "/proxy-logs".to_string(),
            aliases: vec!["kobo".to_string(), "sync".to_string()],
            icon: "proxy".to_string(),
        },
        PageDocument {
            id: "chat-logs".to_string(),
            label: "Chat Turn Logs".to_string(),
            path: "/chat-logs".to_string(),
            aliases: vec![
                "chat".to_string(),
                "bot".to_string(),
                "turn".to_string(),
                "llm".to_string(),
                "assistant".to_string(),
                "debug".to_string(),
            ],
            icon: "chatLogs".to_string(),
        },
        PageDocument {
            id: "devices".to_string(),
            label: "Devices".to_string(),
            path: "/settings/devices".to_string(),
            aliases: vec![
                "kobo".to_string(),
                "reader".to_string(),
                "ereader".to_string(),
            ],
            icon: "devices".to_string(),
        },
        PageDocument {
            id: "media-roots".to_string(),
            label: "Media Roots".to_string(),
            path: "/settings/media-roots".to_string(),
            aliases: vec![
                "root".to_string(),
                "folder".to_string(),
                "directory".to_string(),
                "scan".to_string(),
                "media".to_string(),
                "library".to_string(),
            ],
            icon: "media-roots".to_string(),
        },
        PageDocument {
            id: "users".to_string(),
            label: "Users".to_string(),
            path: "/settings/users".to_string(),
            aliases: vec![],
            icon: "users".to_string(),
        },
        PageDocument {
            id: "chat-identities".to_string(),
            label: "Chat Identities".to_string(),
            path: "/settings/chat-identities".to_string(),
            aliases: vec![
                "chat".to_string(),
                "bot".to_string(),
                "google".to_string(),
                "pairing".to_string(),
                "identity".to_string(),
            ],
            icon: "chatIdentities".to_string(),
        },
        PageDocument {
            id: "chat-memory".to_string(),
            label: "Chat Memory".to_string(),
            path: "/settings/chat-memory".to_string(),
            aliases: vec![
                "memory".to_string(),
                "facts".to_string(),
                "profile".to_string(),
                "remember".to_string(),
                "forget".to_string(),
                "privacy".to_string(),
                "assistant".to_string(),
            ],
            icon: "chatMemory".to_string(),
        },
        PageDocument {
            id: "sessions".to_string(),
            label: "Sessions".to_string(),
            path: "/settings/sessions".to_string(),
            aliases: vec![
                "device".to_string(),
                "login".to_string(),
                "revoke".to_string(),
                "signed in".to_string(),
                "logout".to_string(),
                "linked".to_string(),
            ],
            icon: "sessions".to_string(),
        },
        PageDocument {
            id: "stremio-history".to_string(),
            label: "Stremio History".to_string(),
            path: "/settings/stremio-history".to_string(),
            aliases: vec![
                "stremio".to_string(),
                "import".to_string(),
                "watched".to_string(),
                "migrate".to_string(),
                "continue watching".to_string(),
            ],
            icon: "chatMemory".to_string(),
        },
        PageDocument {
            id: "tokens".to_string(),
            label: "API Tokens".to_string(),
            path: "/settings/tokens".to_string(),
            aliases: vec!["api".to_string(), "key".to_string(), "auth".to_string()],
            icon: "tokens".to_string(),
        },
        PageDocument {
            id: "general".to_string(),
            label: "General Settings".to_string(),
            path: "/settings/general".to_string(),
            aliases: vec![
                "config".to_string(),
                "configuration".to_string(),
                "system".to_string(),
                "watcher".to_string(),
                "cache".to_string(),
                "pagination".to_string(),
            ],
            icon: "general".to_string(),
        },
        PageDocument {
            id: "audio".to_string(),
            label: "Audio & Speech Settings".to_string(),
            path: "/settings/audio".to_string(),
            aliases: vec![
                "tts".to_string(),
                "text-to-speech".to_string(),
                "speech".to_string(),
                "transcription".to_string(),
                "whisper".to_string(),
                "stt".to_string(),
            ],
            icon: "audio".to_string(),
        },
        PageDocument {
            id: "voice".to_string(),
            label: "Voice Presets".to_string(),
            path: "/settings/voice".to_string(),
            aliases: vec![
                "tts".to_string(),
                "voice".to_string(),
                "preset".to_string(),
                "clone".to_string(),
                "emotion".to_string(),
                "speech".to_string(),
            ],
            icon: "voice".to_string(),
        },
        PageDocument {
            id: "obtain".to_string(),
            label: "Obtain Settings".to_string(),
            path: "/settings/obtain".to_string(),
            aliases: vec!["download".to_string(), "kobload".to_string()],
            icon: "obtain".to_string(),
        },
        PageDocument {
            id: "streaming".to_string(),
            label: "Streaming Settings".to_string(),
            path: "/settings/streaming".to_string(),
            aliases: vec![
                "debrid".to_string(),
                "stremio".to_string(),
                "real-debrid".to_string(),
                "torbox".to_string(),
                "cache".to_string(),
            ],
            icon: "streaming".to_string(),
        },
        PageDocument {
            id: "cast".to_string(),
            label: "Cast Settings".to_string(),
            path: "/settings/cast".to_string(),
            aliases: vec![
                "chromecast".to_string(),
                "google tv".to_string(),
                "casting".to_string(),
                "receiver".to_string(),
            ],
            icon: "cast".to_string(),
        },
        PageDocument {
            id: "metadata".to_string(),
            label: "Metadata Settings".to_string(),
            path: "/settings/metadata".to_string(),
            aliases: vec!["info".to_string(), "data".to_string()],
            icon: "metadata".to_string(),
        },
        PageDocument {
            id: "subtitles".to_string(),
            label: "Subtitle Settings".to_string(),
            path: "/settings/subtitles".to_string(),
            aliases: vec![
                "subtitle".to_string(),
                "opensubtitles".to_string(),
                "captions".to_string(),
                "srt".to_string(),
                "vtt".to_string(),
            ],
            icon: "subtitles".to_string(),
        },
        PageDocument {
            id: "search-settings".to_string(),
            label: "Search & AI Settings".to_string(),
            path: "/settings/search".to_string(),
            aliases: vec![
                "meili".to_string(),
                "meilisearch".to_string(),
                "index".to_string(),
                "indexer".to_string(),
                "koblem".to_string(),
                "llm".to_string(),
                "chat".to_string(),
            ],
            icon: "search".to_string(),
        },
        PageDocument {
            id: "integrations".to_string(),
            label: "Integrations".to_string(),
            path: "/settings/integrations".to_string(),
            aliases: vec!["connect".to_string(), "external".to_string()],
            icon: "integrations".to_string(),
        },
        PageDocument {
            id: "notification-inbox".to_string(),
            label: "Notification Inbox".to_string(),
            path: "/notifications".to_string(),
            aliases: vec![
                "inbox".to_string(),
                "alerts".to_string(),
                "bell".to_string(),
            ],
            icon: "notifications".to_string(),
        },
        PageDocument {
            id: "notification-settings".to_string(),
            label: "Notification Settings".to_string(),
            path: "/settings/notifications".to_string(),
            aliases: vec![
                "notify".to_string(),
                "push".to_string(),
                "pushover".to_string(),
                "plex".to_string(),
                "alert".to_string(),
            ],
            icon: "notifications".to_string(),
        },
        PageDocument {
            id: "jobs".to_string(),
            label: "Jobs".to_string(),
            path: "/jobs".to_string(),
            aliases: vec![
                "tasks".to_string(),
                "background".to_string(),
                "scheduled".to_string(),
                "queue".to_string(),
                "history".to_string(),
            ],
            icon: "jobs".to_string(),
        },
        PageDocument {
            id: "job-concurrency".to_string(),
            label: "Job Concurrency".to_string(),
            path: "/settings/jobs".to_string(),
            aliases: vec![
                "parallelism".to_string(),
                "workers".to_string(),
                "threads".to_string(),
            ],
            icon: "jobs".to_string(),
        },
        PageDocument {
            id: "playback_reports".to_string(),
            label: "Playback Reports".to_string(),
            path: "/settings/diagnostics".to_string(),
            aliases: vec![
                "errors".to_string(),
                "failures".to_string(),
                "diagnostics".to_string(),
                "crash".to_string(),
                "client reports".to_string(),
            ],
            icon: "diagnostics".to_string(),
        },
        PageDocument {
            id: "backup".to_string(),
            label: "Backup".to_string(),
            path: "/settings/backup".to_string(),
            aliases: vec![
                "export".to_string(),
                "restore".to_string(),
                "save".to_string(),
            ],
            icon: "backup".to_string(),
        },
        PageDocument {
            id: "people".to_string(),
            label: "People".to_string(),
            path: "/people".to_string(),
            aliases: vec![
                "person".to_string(),
                "actor".to_string(),
                "director".to_string(),
                "cast".to_string(),
                "crew".to_string(),
            ],
            icon: "people".to_string(),
        },
        PageDocument {
            id: "calendar".to_string(),
            label: "Calendar".to_string(),
            path: "/calendar".to_string(),
            aliases: vec![
                "upcoming".to_string(),
                "releases".to_string(),
                "schedule".to_string(),
            ],
            icon: "calendar".to_string(),
        },
        PageDocument {
            id: "sports".to_string(),
            label: "Sports".to_string(),
            path: "/sports".to_string(),
            aliases: vec![
                "league".to_string(),
                "motorsport".to_string(),
                "motogp".to_string(),
                "race".to_string(),
                "racing".to_string(),
                "formula".to_string(),
            ],
            icon: "sports".to_string(),
        },
        PageDocument {
            id: "discover-settings".to_string(),
            label: "Discover Settings".to_string(),
            path: "/settings/discover".to_string(),
            aliases: vec![
                "streaming services".to_string(),
                "netflix".to_string(),
                "region".to_string(),
            ],
            icon: "discover".to_string(),
        },
        PageDocument {
            id: "migration".to_string(),
            label: "Migration".to_string(),
            path: "/settings/migration".to_string(),
            aliases: vec![
                "sonarr".to_string(),
                "radarr".to_string(),
                "import".to_string(),
                "migrate".to_string(),
            ],
            icon: "migration".to_string(),
        },
        PageDocument {
            id: "profile".to_string(),
            label: "Profile".to_string(),
            path: "/profile".to_string(),
            aliases: vec![
                "account".to_string(),
                "avatar".to_string(),
                "password".to_string(),
                "user".to_string(),
            ],
            icon: "profile".to_string(),
        },
        PageDocument {
            id: "iptv".to_string(),
            label: "Live TV Home".to_string(),
            path: "/iptv".to_string(),
            aliases: vec![
                "live".to_string(),
                "tv".to_string(),
                "iptv".to_string(),
                "home".to_string(),
            ],
            icon: "iptv".to_string(),
        },
        PageDocument {
            id: "iptv-channels".to_string(),
            label: "Channels".to_string(),
            path: "/iptv/channels".to_string(),
            aliases: vec![
                "channels".to_string(),
                "live".to_string(),
                "stream".to_string(),
                "iptv".to_string(),
            ],
            icon: "iptv".to_string(),
        },
        PageDocument {
            id: "iptv-recordings".to_string(),
            label: "Recordings".to_string(),
            path: "/iptv/recordings".to_string(),
            aliases: vec![
                "recording".to_string(),
                "dvr".to_string(),
                "record".to_string(),
            ],
            icon: "iptv".to_string(),
        },
        PageDocument {
            id: "livetv".to_string(),
            label: "Live TV".to_string(),
            path: "/livetv".to_string(),
            aliases: vec![
                "livetv".to_string(),
                "antenna".to_string(),
                "broadcast".to_string(),
                "tuner".to_string(),
                "hdhomerun".to_string(),
            ],
            icon: "livetv".to_string(),
        },
        PageDocument {
            id: "livetv-guide".to_string(),
            label: "TV Guide".to_string(),
            path: "/livetv/guide".to_string(),
            aliases: vec![
                "guide".to_string(),
                "epg".to_string(),
                "listings".to_string(),
                "whats on".to_string(),
            ],
            icon: "livetv".to_string(),
        },
        PageDocument {
            id: "livetv-channels".to_string(),
            label: "Live TV Channels".to_string(),
            path: "/livetv/channels".to_string(),
            aliases: vec![
                "channels".to_string(),
                "lineup".to_string(),
                "scan".to_string(),
                "tuner".to_string(),
            ],
            icon: "livetv".to_string(),
        },
        PageDocument {
            id: "livetv-recordings".to_string(),
            label: "Live TV Recordings".to_string(),
            path: "/livetv/recordings".to_string(),
            aliases: vec![
                "dvr".to_string(),
                "recordings".to_string(),
                "record".to_string(),
            ],
            icon: "livetv".to_string(),
        },
        PageDocument {
            id: "kobo-proxy".to_string(),
            label: "Kobo Proxy Settings".to_string(),
            path: "/settings/kobo".to_string(),
            aliases: vec![
                "kobo".to_string(),
                "proxy".to_string(),
                "sync".to_string(),
                "entitlement".to_string(),
            ],
            icon: "kobo".to_string(),
        },
        PageDocument {
            id: "processing".to_string(),
            label: "Processing Settings".to_string(),
            path: "/settings/processing".to_string(),
            aliases: vec![
                "enrichment".to_string(),
                "thumbnails".to_string(),
                "skip detection".to_string(),
                "intro".to_string(),
                "credits".to_string(),
            ],
            icon: "processing".to_string(),
        },
    ]
}

/// Static commands registry for search indexing.
pub fn get_static_commands() -> Vec<CommandDocument> {
    vec![
        CommandDocument {
            id: "toggle-theme".to_string(),
            label: "Toggle theme".to_string(),
            action: "toggleTheme".to_string(),
            aliases: vec!["dark".to_string(), "light".to_string(), "mode".to_string()],
            icon: "theme".to_string(),
        },
        CommandDocument {
            id: "refresh-library".to_string(),
            label: "Refresh library".to_string(),
            action: "refreshLibrary".to_string(),
            aliases: vec!["reload".to_string(), "sync".to_string()],
            icon: "refresh".to_string(),
        },
        CommandDocument {
            id: "reindex-search".to_string(),
            label: "Rebuild search index".to_string(),
            action: "reindexSearch".to_string(),
            aliases: vec!["rebuild".to_string(), "index".to_string()],
            icon: "search".to_string(),
        },
        CommandDocument {
            id: "metadata-clear-cache".to_string(),
            label: "Metadata: Clear Cache".to_string(),
            action: "navigate:/settings/metadata".to_string(),
            aliases: vec!["cache".to_string(), "purge".to_string()],
            icon: "metadata".to_string(),
        },
        CommandDocument {
            id: "metadata-clear-unowned".to_string(),
            label: "Metadata: Clear Unowned Books".to_string(),
            action: "navigate:/settings/metadata".to_string(),
            aliases: vec!["unowned".to_string(), "cleanup".to_string()],
            icon: "metadata".to_string(),
        },
        CommandDocument {
            id: "metadata-write-all".to_string(),
            label: "Metadata: Write to All Files".to_string(),
            action: "navigate:/settings/metadata".to_string(),
            aliases: vec![
                "write".to_string(),
                "embed".to_string(),
                "ebook-meta".to_string(),
            ],
            icon: "metadata".to_string(),
        },
    ]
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
        let settings = crate::settings_catalog::documents().to_vec();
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

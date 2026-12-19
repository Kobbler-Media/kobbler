//! Ingest queue repository operations.
//!
//! This module is split into submodules for maintainability:
//! - `crud`: Create, update, delete operations
//! - `queries`: List and query operations
//! - `waiting`: what still needs a decision, and how it is grouped and counted

use serde::Deserialize;
use serde::Serialize;
use sqlx::prelude::FromRow;

mod crud;
mod queries;
mod waiting;

// Re-export all CRUD operations
pub use crate::repositories::ingest_queue::crud::{
    UploadInput, approve, batch_reject, create, create_for_upload, delete, exists_by_path,
    get_by_id, get_cover, hash_exists, reject, restore, set_converting, set_error, update,
    update_cover, update_cover_and_set_pending, update_status, update_status_if_pending,
};

// Re-export query operations
pub use crate::repositories::ingest_queue::queries::{
    ExtractionItem, ListFilters, StatusCounts, get_by_id_full, get_status_counts, list_extracting,
    list_with_filters,
};
pub use crate::repositories::ingest_queue::waiting::{count_waiting_groups, group_key};

use super::Result;
use serde_json::Value;
use time::OffsetDateTime;
use uuid::Uuid;

/// Input for creating an ingest queue item.
#[derive(Debug, Default)]
pub struct IngestQueueInput {
    pub file_path: String,
    pub file_name: String,
    pub file_size: i64,
    pub file_hash: Option<String>,
    pub source_mtime: Option<OffsetDateTime>,
    pub source_format: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub language: Option<String>,
    pub publisher: Option<String>,
    pub pubdate: Option<OffsetDateTime>,
    pub cover: Option<Vec<u8>>,
    /// Pending authors not yet linked: [{name, hardcover_id?, image_url?}]
    pub pending_authors: Option<Value>,
    /// Pending series not yet linked: {name, hardcover_id?}
    pub pending_series: Option<Value>,
    /// Source metadata: provenance info (source_type, provider, external_id, subjects)
    pub source_metadata: Option<Value>,
    pub update_target_book_id: Option<Uuid>,
    pub status: String,
}

/// Input for updating an ingest queue item.
#[derive(Debug, Default)]
pub struct IngestQueueUpdate {
    pub title: Option<String>,
    pub description: Option<String>,
    pub language: Option<String>,
    pub publisher: Option<String>,
    pub pubdate: Option<OffsetDateTime>,
    pub cover: Option<Vec<u8>>,
    /// Pending authors not yet linked: [{name, hardcover_id?, image_url?}]
    pub pending_authors: Option<Value>,
    /// Pending series not yet linked: {name, hardcover_id?}
    pub pending_series: Option<Value>,
    pub pending_series_index: Option<f64>,
    /// Source metadata: provenance info (source_type, provider, external_id, subjects)
    pub source_metadata: Option<Value>,
    pub update_target_book_id: Option<Uuid>,
    pub status: Option<String>,
    pub conversion_error: Option<String>,
}

/// An item in the ingest queue (book row with ingest_status set).
///
/// Field names match Book/LibraryBook for consistency. SQL aliases in SELECT_COLS
/// map DB columns to these names.
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct IngestQueueItem {
    pub id: Uuid,
    pub file_path: String,
    pub file_name: String,
    pub file_size: i64,
    #[sqlx(default)]
    pub file_hash: Option<String>,
    #[sqlx(default)]
    pub source_mtime: Option<OffsetDateTime>,
    pub source_format: String,
    // -- Book-shaped fields --
    #[sqlx(default)]
    pub title: Option<String>,
    /// Linked authors as JSONB array of {id, name}
    #[sqlx(default)]
    pub linked_authors: Option<serde_json::Value>,
    /// Flat merged author names (linked + pending) for backwards compat in approve flow
    #[sqlx(default)]
    pub merged_author_names: Option<Vec<String>>,
    #[sqlx(default)]
    pub description: Option<String>,
    #[sqlx(default)]
    pub series_id: Option<Uuid>,
    #[sqlx(default)]
    pub series_name: Option<String>,
    #[sqlx(default)]
    pub series_index: Option<f64>,
    #[sqlx(default)]
    pub language: Option<String>,
    #[sqlx(default)]
    pub publisher: Option<String>,
    #[sqlx(default)]
    pub pubdate: Option<OffsetDateTime>,
    #[sqlx(default)]
    pub identifiers: serde_json::Value,
    #[sqlx(default)]
    pub rating: Option<f64>,
    #[sqlx(default)]
    pub page_count: Option<i32>,
    #[sqlx(default)]
    pub genres: Vec<String>,
    // Note: extracted_cover is BYTEA, we don't load it by default but we track if it exists
    #[sqlx(default)]
    pub has_cover: bool,
    /// Pending authors not yet linked: [{name, hardcover_id?, image_url?}]
    #[sqlx(default)]
    pub pending_authors: Option<serde_json::Value>,
    /// Pending series not yet linked: {name, hardcover_id?}
    #[sqlx(default)]
    pub pending_series: Option<serde_json::Value>,
    #[sqlx(default)]
    pub pending_series_index: Option<f64>,
    /// Source metadata: provenance info (source_type, provider, external_id, subjects)
    #[sqlx(default)]
    pub source_metadata: Option<serde_json::Value>,
    pub status: String,
    #[sqlx(default)]
    pub conversion_error: Option<String>,
    /// If set, this is an update to an existing book rather than a new ingestion.
    #[sqlx(default)]
    pub update_target_book_id: Option<Uuid>,
    pub created_at: OffsetDateTime,
    #[sqlx(default)]
    pub updated_at: Option<OffsetDateTime>,
}

impl IngestQueueItem {
    pub fn status(&self) -> IngestQueueStatus {
        IngestQueueStatus::from(self.status.as_str())
    }
}

/// Status of an item in the ingest queue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IngestQueueStatus {
    /// Metadata is being extracted from the file.
    Extracting,
    /// Ready for user review/approval.
    Pending,
    /// Being converted to KEPUB format.
    Converting,
    /// Approved and ingested into library.
    Approved,
    /// Rejected by user.
    Rejected,
    /// Error during processing.
    Error,
}

impl From<&str> for IngestQueueStatus {
    fn from(s: &str) -> Self {
        match s.to_lowercase().as_str() {
            "extracting" => IngestQueueStatus::Extracting,
            "converting" => IngestQueueStatus::Converting,
            "approved" => IngestQueueStatus::Approved,
            "rejected" => IngestQueueStatus::Rejected,
            "error" => IngestQueueStatus::Error,
            _ => IngestQueueStatus::Pending,
        }
    }
}

impl IngestQueueStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            IngestQueueStatus::Extracting => "extracting",
            IngestQueueStatus::Pending => "pending",
            IngestQueueStatus::Converting => "converting",
            IngestQueueStatus::Approved => "approved",
            IngestQueueStatus::Rejected => "rejected",
            IngestQueueStatus::Error => "error",
        }
    }
}

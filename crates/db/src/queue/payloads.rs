//! Job payloads built by code below the handlers that read them.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Deserialize, Serialize)]
pub struct MediaAnalyzePayload {
    pub file_id: Uuid,
    /// "episode" | "movie" | "audiobook"
    pub media_type: String,
    #[serde(default)]
    pub force_regen: bool,
    /// Set by the manual-button flow so the UI can correlate the run row.
    #[serde(default)]
    pub run_id: Option<Uuid>,
    /// "manual" | "auto_ingest" | "backfill". Required — every caller names
    /// its source so we can segment run stats by trigger.
    pub triggered_by: String,
    /// Fill only the checks added after a file was analysed: the picture area, read from
    /// the trickplay already on disk, and the downmix peak, from an audio-only decode.
    /// No skip_detect behind it.
    #[serde(default)]
    pub gaps_only: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SessionCleanupPayload {
    pub dir: String,
}

pub const KEEP_JOB: &str = "debrid_keep";

pub const APPROVE_JOB: &str = "book_cast_approve";

pub const SEARCH_VECTORS_JOB: &str = "search_vectors";

//! Handler for file availability check jobs.
//!
//! Checks if book files exist on disk and updates their availability status.

use async_trait::async_trait;
use kobbler_acquire::file_availability::check_file_availability;
use kobbler_db::queue::JobError;
use kobbler_db::queue::worker::JobHandler;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
use uuid::Uuid;

/// Payload for file_availability_check jobs.
/// If `book_id` is provided, checks only files for that book.
/// If not provided, checks all files.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct FileAvailabilityPayload {
    /// Check files for a specific book.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub book_id: Option<Uuid>,
}

/// Handler for file_availability_check jobs.
pub struct FileAvailabilityHandler {
    pool: PgPool,
}

impl FileAvailabilityHandler {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl JobHandler for FileAvailabilityHandler {
    fn job_type(&self) -> &'static str {
        "file_availability_check"
    }

    async fn execute(
        &self,
        job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> Result<Value, JobError> {
        nats_jobs::check_cancelled(&cancel)?;
        let payload: FileAvailabilityPayload = serde_json::from_value(payload)?;

        info!(
            job_id = %job_id,
            book_id = ?payload.book_id,
            "Starting file availability check"
        );

        let result = check_file_availability(&self.pool, payload.book_id).await?;

        let checked = result.get("checked").and_then(|v| v.as_i64()).unwrap_or(0);
        let unavailable = result
            .get("unavailable")
            .and_then(|v| v.as_i64())
            .unwrap_or(0);

        if unavailable > 0 {
            warn!(
                job_id = %job_id,
                checked = checked,
                unavailable = unavailable,
                "File availability check found unavailable files"
            );
        } else {
            info!(
                job_id = %job_id,
                checked = checked,
                "File availability check completed, all files available"
            );
        }

        Ok(result)
    }
}

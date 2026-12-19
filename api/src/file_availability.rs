//! Marks library files that have gone missing or come back.

use crate::queue::JobError;
use kobbler_db::repositories::audiobook_files;
use kobbler_db::repositories::book_files;
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

/// Check file availability for book files.
///
/// Verifies that files referenced in the database actually exist on disk,
/// and updates their availability status accordingly.
pub async fn check_file_availability(
    pool: &PgPool,
    book_id: Option<Uuid>,
) -> Result<Value, JobError> {
    let files = book_files::list_for_availability_check(pool, book_id).await?;

    let total = files.len();
    let mut checked = 0;
    let mut unavailable = 0;
    let mut restored = 0;

    for file in files {
        checked += 1;
        let exists = tokio::fs::try_exists(&file.file_path)
            .await
            .unwrap_or(false);

        if exists && !file.available {
            // File was unavailable but now exists again
            let _ = book_files::set_available(pool, file.id).await;
            restored += 1;
        } else if !exists && file.available {
            // File was available but no longer exists
            let _ = book_files::set_unavailable(pool, file.id).await;
            unavailable += 1;
        } else if exists {
            // File exists and is already marked available — just touch it
            let _ = book_files::touch(pool, file.id).await;
        }
    }

    // Second pass: check audiobook_files
    let audio_files = audiobook_files::list_for_availability_check(pool, book_id).await?;
    let audio_total = audio_files.len();

    for file in audio_files {
        checked += 1;
        let exists = tokio::fs::try_exists(&file.file_path)
            .await
            .unwrap_or(false);

        if exists && !file.available {
            let _ = audiobook_files::set_available(pool, file.id).await;
            restored += 1;
        } else if !exists && file.available {
            let _ = audiobook_files::set_unavailable(pool, file.id).await;
            unavailable += 1;
        }
    }

    let available = checked - unavailable;
    Ok(serde_json::json!({
        "checked": checked,
        "total": total + audio_total,
        "available": available,
        "unavailable": unavailable,
        "restored": restored,
    }))
}

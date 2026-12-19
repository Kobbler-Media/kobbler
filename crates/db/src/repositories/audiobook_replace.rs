//! What replacing a book's audiobook changes besides its files.

use super::Result;
use serde_json::Value;
use sqlx::{Executor, Postgres, Transaction};
use uuid::Uuid;

/// The provenance of the import the audiobook came in by. Only the track an
/// import went through carries it; tracks copied in beside it have none.
pub async fn release_metadata<'e, E>(exec: E, book_id: Uuid) -> Result<Option<Value>>
where
    E: Executor<'e, Database = Postgres>,
{
    let metadata = sqlx::query_scalar!(
        r#"
        SELECT source_metadata AS "source_metadata!"
        FROM audiobook_files
        WHERE book_id = $1
          AND (source_metadata ? 'release_title' OR source_metadata ? 'info_hash')
        ORDER BY file_index, file_path
        LIMIT 1
        "#,
        book_id,
    )
    .fetch_optional(exec)
    .await?;
    Ok(metadata)
}

/// Rewrites listening positions and bookmarks in the book's tracks as seconds
/// into the whole book, with no track, before the tracks are deleted: track ids
/// do not outlive the release, and time into the book maps onto the next one.
pub async fn places_to_book_time(tx: &mut Transaction<'_, Postgres>, book_id: Uuid) -> Result<()> {
    sqlx::query!(
        r#"
        WITH offsets AS (
            SELECT id, COALESCE(SUM(COALESCE(duration_seconds, 0)) OVER (
                ORDER BY file_index, file_path
                ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
            ), 0) AS start
            FROM audiobook_files
            WHERE book_id = $1
        )
        UPDATE reading_bookmark rb
        SET location_value = (o.start + split_part(rb.location_value, ':', 2)::float8)::text,
            last_modified_at = NOW()
        FROM reading_states rs, offsets o
        WHERE rb.reading_state_id = rs.id
          AND rs.book_id = $1
          AND rb.location_type = 'audiobook'
          AND rb.location_value ~ '^[0-9a-fA-F-]{36}:[0-9]+(\.[0-9]+)?$'
          AND o.id::text = split_part(rb.location_value, ':', 1)
        "#,
        book_id,
    )
    .execute(&mut **tx)
    .await?;
    sqlx::query!(
        r#"
        WITH offsets AS (
            SELECT id, COALESCE(SUM(COALESCE(duration_seconds, 0)) OVER (
                ORDER BY file_index, file_path
                ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
            ), 0) AS start
            FROM audiobook_files
            WHERE book_id = $1
        )
        UPDATE audiobook_bookmarks b
        SET position_seconds = o.start + b.position_seconds, audiobook_file_id = NULL
        FROM offsets o
        WHERE b.audiobook_file_id = o.id
        "#,
        book_id,
    )
    .execute(&mut **tx)
    .await?;
    Ok(())
}

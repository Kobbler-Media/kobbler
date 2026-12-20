//! The "To sort" inbox: files a scan found that are not in the library and not
//! skipped, and placing them as episodes.

use serde_json::Value;
use sqlx::{PgPool, Row};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::repositories::Result;

pub const WAITING: &[&str] = &["pending", "identified", "unmatched", "ambiguous", "review"];

pub struct InboxRow {
    pub id: Uuid,
    pub file_path: String,
    pub file_name: String,
    pub file_size: Option<i64>,
    pub match_status: String,
    pub interpretation: Option<Value>,
    pub candidate: Option<Value>,
    pub candidate_count: i32,
    pub available: bool,
    pub created_at: OffsetDateTime,
    pub modified_at: Option<OffsetDateTime>,
}

pub async fn list(pool: &PgPool, media_root_id: Uuid, limit: i64) -> Result<(Vec<InboxRow>, i64)> {
    let statuses: Vec<String> = WAITING.iter().map(|s| s.to_string()).collect();
    let rows = sqlx::query(
        r#"
        SELECT id, file_path, file_name, file_size, match_status, interpretation,
               CASE WHEN jsonb_typeof(match_candidates) = 'array' THEN match_candidates->0 END AS candidate,
               CASE WHEN jsonb_typeof(match_candidates) = 'array'
                    THEN jsonb_array_length(match_candidates) ELSE 0 END AS candidate_count,
               available, created_at, file_mtime
        FROM media_root_files
        WHERE media_root_id = $1 AND match_status = ANY($2)
        ORDER BY file_path
        LIMIT $3
        "#,
    )
    .bind(media_root_id)
    .bind(&statuses)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    let total: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM media_root_files WHERE media_root_id = $1 AND match_status = ANY($2)",
    )
    .bind(media_root_id)
    .bind(&statuses)
    .fetch_one(pool)
    .await?;
    let items = rows
        .into_iter()
        .map(|r| InboxRow {
            id: r.get("id"),
            file_path: r.get("file_path"),
            file_name: r.get("file_name"),
            file_size: r.get("file_size"),
            match_status: r.get("match_status"),
            interpretation: r.get("interpretation"),
            candidate: r.get("candidate"),
            candidate_count: r.get("candidate_count"),
            available: r.get("available"),
            created_at: r.get("created_at"),
            modified_at: r.get("file_mtime"),
        })
        .collect();
    Ok((items, total))
}

/// One file's new reading and confirmed candidate. All or none are written.
pub struct Placement {
    pub id: Uuid,
    pub interpretation: Value,
    pub candidates: Value,
}

pub async fn place(pool: &PgPool, placements: &[Placement]) -> Result<()> {
    let mut tx = pool.begin().await?;
    for p in placements {
        sqlx::query(
            r#"
            UPDATE media_root_files SET
                interpretation = $2,
                match_candidates = $3,
                match_status = 'review',
                updated_at = NOW()
            WHERE id = $1
            "#,
        )
        .bind(p.id)
        .bind(&p.interpretation)
        .bind(&p.candidates)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

//! Episode skip segments repository (intro/credits detection results).

use super::Result;
use sqlx::{Executor, Postgres, Row};
use uuid::Uuid;

#[derive(Debug, serde::Serialize)]
pub struct SkipSegmentRow {
    pub id: Uuid,
    pub episode_file_id: Uuid,
    pub segment_type: String,
    pub start_seconds: f64,
    pub end_seconds: f64,
    pub source: String,
    pub confidence: Option<f64>,
    pub config_tag: Option<String>,
}

#[allow(clippy::too_many_arguments)]
pub async fn upsert<'e, E>(
    exec: E,
    episode_file_id: Uuid,
    segment_type: &str,
    start_seconds: f64,
    end_seconds: f64,
    source: &str,
    confidence: Option<f64>,
    config_tag: Option<&str>,
) -> Result<Option<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let id = Uuid::now_v7();
    let row = sqlx::query(
        r#"
        INSERT INTO episode_skip_segments (id, episode_file_id, segment_type, start_seconds, end_seconds, source, confidence, config_tag)
        SELECT $1, $2, $3, $4, $5, $6, $7, $8
        WHERE NOT EXISTS (
            SELECT 1 FROM episode_skip_segments
            WHERE episode_file_id = $2 AND segment_type = $3 AND source = 'manual'
        )
        ON CONFLICT (episode_file_id, segment_type, start_seconds) DO UPDATE
            SET end_seconds = EXCLUDED.end_seconds,
                source = EXCLUDED.source,
                confidence = EXCLUDED.confidence,
                config_tag = EXCLUDED.config_tag
        WHERE episode_skip_segments.source != 'manual'
        RETURNING id
        "#,
    )
    .bind(id)
    .bind(episode_file_id)
    .bind(segment_type)
    .bind(start_seconds)
    .bind(end_seconds)
    .bind(source)
    .bind(confidence)
    .bind(config_tag)
    .fetch_optional(exec)
    .await?;
    Ok(row.map(|r| r.get("id")))
}

pub async fn list_by_episode_file<'e, E>(exec: E, file_id: Uuid) -> Result<Vec<SkipSegmentRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query(
        r#"
        SELECT id, episode_file_id, segment_type, start_seconds, end_seconds, source, confidence, config_tag
        FROM episode_skip_segments
        WHERE episode_file_id = $1 AND NOT (start_seconds = 0 AND end_seconds = 0)
        ORDER BY start_seconds
        "#,
    )
    .bind(file_id)
    .fetch_all(exec)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| SkipSegmentRow {
            id: r.get("id"),
            episode_file_id: r.get("episode_file_id"),
            segment_type: r.get("segment_type"),
            start_seconds: r.get("start_seconds"),
            end_seconds: r.get("end_seconds"),
            source: r.get("source"),
            confidence: r.get("confidence"),
            config_tag: r.get("config_tag"),
        })
        .collect())
}

pub async fn delete_by_episode_file<'e, E>(exec: E, file_id: Uuid) -> Result<u64>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query("DELETE FROM episode_skip_segments WHERE episode_file_id = $1")
        .bind(file_id)
        .execute(exec)
        .await?;
    Ok(result.rows_affected())
}

/// Replace every row of one segment type with spans set by hand. No spans leaves a
/// (0,0) manual marker: the type was checked and has nothing to skip, and `upsert`
/// will not bring detection's guess back.
pub async fn replace_by_hand(
    conn: &mut sqlx::PgConnection,
    episode_file_id: Uuid,
    segment_type: &str,
    spans: &[(f64, f64)],
) -> Result<()> {
    sqlx::query(
        "DELETE FROM episode_skip_segments WHERE episode_file_id = $1 AND segment_type = $2",
    )
    .bind(episode_file_id)
    .bind(segment_type)
    .execute(&mut *conn)
    .await?;
    let marker = [(0.0, 0.0)];
    let rows = if spans.is_empty() { &marker[..] } else { spans };
    for &(start, end) in rows {
        sqlx::query(
            "INSERT INTO episode_skip_segments (id, episode_file_id, segment_type, start_seconds, end_seconds, source)
             VALUES ($1, $2, $3, $4, $5, 'manual')",
        )
        .bind(Uuid::now_v7())
        .bind(episode_file_id)
        .bind(segment_type)
        .bind(start)
        .bind(end)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Delete the chapter-sourced segment for a specific file and segment type.
/// Used when a detected segment with `chapter_confirmed` supersedes the chapter marker.
pub async fn delete_chapter_for_type<'e, E>(
    exec: E,
    episode_file_id: Uuid,
    segment_type: &str,
) -> Result<u64>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query(
        "DELETE FROM episode_skip_segments WHERE episode_file_id = $1 AND segment_type = $2 AND source = 'chapter'",
    )
    .bind(episode_file_id)
    .bind(segment_type)
    .execute(exec)
    .await?;
    Ok(result.rows_affected())
}

/// Delete all auto-detected segments for a set of episode files, preserving
/// manual overrides and chapter-sourced segments.
pub async fn delete_auto_detected<'e, E>(exec: E, episode_file_ids: &[Uuid]) -> Result<u64>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query(
        "DELETE FROM episode_skip_segments WHERE episode_file_id = ANY($1) AND source NOT IN ('chapter', 'manual')",
    )
    .bind(episode_file_ids)
    .execute(exec)
    .await?;
    Ok(result.rows_affected())
}

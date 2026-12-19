//! The newest file on disk for each episode, for episode lists that show its size and copy.

use super::Result;
use serde_json::Value;
use sqlx::{Executor, Postgres};
use uuid::Uuid;

pub struct EpisodeFileSummaryRow {
    pub episode_id: Uuid,
    pub file_path: String,
    pub file_size: Option<i64>,
    pub quality: Option<Value>,
    pub release_title: Option<String>,
}

pub async fn newest_on_disk<'e, E>(
    exec: E,
    episode_ids: &[Uuid],
) -> Result<Vec<EpisodeFileSummaryRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    Ok(sqlx::query_as!(
        EpisodeFileSummaryRow,
        r#"
        SELECT DISTINCT ON (tefe.episode_id)
               tefe.episode_id, tef.file_path, tef.file_size, tef.quality,
               tef.source_metadata->>'release_title' AS release_title
        FROM tv_episode_file_episodes tefe
        JOIN tv_episode_files tef ON tef.id = tefe.episode_file_id
        WHERE tefe.episode_id = ANY($1) AND tef.available
        ORDER BY tefe.episode_id, tef.created_at DESC
        "#,
        episode_ids,
    )
    .fetch_all(exec)
    .await?)
}

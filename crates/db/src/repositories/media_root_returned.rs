//! Films and episodes whose file is on disk again after it was deleted or went missing.

use sqlx::PgPool;
use uuid::Uuid;

use crate::repositories::Result;

/// Undoes `media_root_files::propagate_unavailable_to_entity_files` for the files that are back.
pub async fn restore_available(pool: &PgPool, media_root_id: Uuid) -> Result<u64> {
    let films = sqlx::query!(
        "UPDATE movie_files f SET available = TRUE
         FROM media_root_files m
         WHERE m.file_path = f.file_path AND m.media_root_id = $1
           AND m.available AND NOT f.available",
        media_root_id,
    )
    .execute(pool)
    .await?;
    let episodes = sqlx::query!(
        "UPDATE tv_episode_files f SET available = TRUE
         FROM media_root_files m
         WHERE m.file_path = f.file_path AND m.media_root_id = $1
           AND m.available AND NOT f.available",
        media_root_id,
    )
    .execute(pool)
    .await?;
    Ok(films.rows_affected() + episodes.rows_affected())
}

/// Scan records still filed under a title that no longer has a file there. The file may be
/// one just deleted that the scan has not missed yet, so check the disk before linking it.
pub async fn list_unlinked(pool: &PgPool, media_root_id: Uuid) -> Result<Vec<Uuid>> {
    let ids = sqlx::query_scalar!(
        "SELECT m.id FROM media_root_files m
         WHERE m.media_root_id = $1 AND m.match_status = 'added' AND m.available
           AND ((m.entity_type = 'movie'
                 AND EXISTS (SELECT 1 FROM movies t WHERE t.id = m.entity_id)
                 AND NOT EXISTS (SELECT 1 FROM movie_files f WHERE f.file_path = m.file_path))
             OR (m.entity_type = 'tv_episode'
                 AND EXISTS (SELECT 1 FROM tv_episodes t WHERE t.id = m.entity_id)
                 AND NOT EXISTS (SELECT 1 FROM tv_episode_files f WHERE f.file_path = m.file_path)))",
        media_root_id,
    )
    .fetch_all(pool)
    .await?;
    Ok(ids)
}

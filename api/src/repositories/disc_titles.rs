//! The titles listed for a Blu-ray movie file: its main feature and extras.

use super::Result;
use crate::bluray::classify::{Title, TitleKind};
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, serde::Serialize)]
pub struct DiscTitleRow {
    pub playlist: i32,
    pub kind: String,
    pub name: Option<String>,
    pub duration_seconds: f64,
}

/// Records what a scan found: the titles, the playlist that plays as the
/// movie, and whether the disc is still encrypted.
pub async fn record_scan(
    pool: &PgPool,
    movie_file_id: Uuid,
    titles: &[Title],
    encrypted: bool,
) -> Result<()> {
    let main = titles
        .iter()
        .find(|t| t.kind == TitleKind::Main)
        .and_then(|t| i32::try_from(t.playlist).ok());
    let mut tx = pool.begin().await?;
    sqlx::query!(
        "UPDATE movie_files SET disc_playlist = $2, disc_encrypted = $3 WHERE id = $1",
        movie_file_id,
        main,
        encrypted,
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "DELETE FROM disc_titles WHERE movie_file_id = $1",
        movie_file_id
    )
    .execute(&mut *tx)
    .await?;
    for t in titles {
        sqlx::query!(
            "INSERT INTO disc_titles (id, movie_file_id, playlist, kind, name, duration_seconds)
             VALUES ($1, $2, $3, $4, $5, $6)",
            Uuid::now_v7(),
            movie_file_id,
            i32::try_from(t.playlist).unwrap_or(i32::MAX),
            t.kind.as_str(),
            t.name.as_deref(),
            t.duration_secs,
        )
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

pub async fn list_by_movie_file(pool: &PgPool, movie_file_id: Uuid) -> Result<Vec<DiscTitleRow>> {
    Ok(sqlx::query_as!(
        DiscTitleRow,
        "SELECT playlist, kind, name, duration_seconds FROM disc_titles
         WHERE movie_file_id = $1 ORDER BY kind <> 'main', playlist",
        movie_file_id,
    )
    .fetch_all(pool)
    .await?)
}

pub async fn get(
    pool: &PgPool,
    movie_file_id: Uuid,
    playlist: i32,
) -> Result<Option<DiscTitleRow>> {
    Ok(sqlx::query_as!(
        DiscTitleRow,
        "SELECT playlist, kind, name, duration_seconds FROM disc_titles
         WHERE movie_file_id = $1 AND playlist = $2",
        movie_file_id,
        playlist,
    )
    .fetch_optional(pool)
    .await?)
}

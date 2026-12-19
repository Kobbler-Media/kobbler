//! The titles listed for a Blu-ray movie file: its main feature and extras.

use super::Result;

use crate::media_types::PictureArea;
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

pub struct UncheckedTitle {
    pub playlist: i32,
    pub duration_seconds: f64,
}

/// The extras of a disc not yet looked at for bars.
pub async fn list_needing_picture(
    pool: &PgPool,
    movie_file_id: Uuid,
) -> Result<Vec<UncheckedTitle>> {
    Ok(sqlx::query_as!(
        UncheckedTitle,
        "SELECT playlist, duration_seconds FROM disc_titles
         WHERE movie_file_id = $1 AND kind <> 'main' AND picture_checked_at IS NULL
         ORDER BY playlist",
        movie_file_id,
    )
    .fetch_all(pool)
    .await?)
}

/// `None` records a title checked and found to have no bars, or none that could be told.
pub async fn record_picture(
    pool: &PgPool,
    movie_file_id: Uuid,
    playlist: i32,
    area: Option<PictureArea>,
) -> Result<()> {
    let area = area.filter(|a| *a != PictureArea::FULL);
    sqlx::query!(
        "UPDATE disc_titles SET picture_x = $3, picture_y = $4, picture_width = $5,
                picture_height = $6, picture_checked_at = NOW()
         WHERE movie_file_id = $1 AND playlist = $2",
        movie_file_id,
        playlist,
        area.map(|a| a.x),
        area.map(|a| a.y),
        area.map(|a| a.width),
        area.map(|a| a.height),
    )
    .execute(pool)
    .await?;
    Ok(())
}

/// The bars-free picture of a title, when it has bars.
pub async fn picture(
    pool: &PgPool,
    movie_file_id: Uuid,
    playlist: i32,
) -> Result<Option<PictureArea>> {
    let row = sqlx::query!(
        "SELECT picture_x, picture_y, picture_width, picture_height FROM disc_titles
         WHERE movie_file_id = $1 AND playlist = $2",
        movie_file_id,
        playlist,
    )
    .fetch_optional(pool)
    .await?;
    Ok(row.and_then(|r| {
        Some(PictureArea {
            x: r.picture_x?,
            y: r.picture_y?,
            width: r.picture_width?,
            height: r.picture_height?,
        })
    }))
}

#[derive(Debug, Clone, PartialEq)]
pub struct Title {
    pub playlist: u32,
    pub kind: TitleKind,
    pub name: Option<String>,
    pub duration_secs: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TitleKind {
    Main,
    Extra,
    DeletedScene,
    Trailer,
}

impl TitleKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Main => "main",
            Self::Extra => "extra",
            Self::DeletedScene => "deleted_scene",
            Self::Trailer => "trailer",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        [Self::Main, Self::Extra, Self::DeletedScene, Self::Trailer]
            .into_iter()
            .find(|k| k.as_str() == s)
    }
}

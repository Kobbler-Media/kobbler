//! Every want still open, read for the Wanted list. Books come from `books::list_wanted`.

use serde_json::Value;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use super::Result;

pub struct WantedMovieRow {
    pub id: Uuid,
    pub title: String,
    pub year: Option<i32>,
    pub images: Value,
    pub want_status: String,
    pub has_file: bool,
    pub updated_at: OffsetDateTime,
}

pub async fn movies(pool: &PgPool, statuses: &[&str]) -> Result<Vec<WantedMovieRow>> {
    let statuses: Vec<String> = statuses.iter().map(|s| s.to_string()).collect();
    let rows = sqlx::query_as!(
        WantedMovieRow,
        r#"SELECT m.id, m.title, m.year, m.images, m.want_status, m.updated_at,
                  EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = m.id) AS "has_file!"
           FROM movies m
           WHERE m.want_status = ANY($1)"#,
        &statuses,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// One row per season holding wanted episodes, a league's season of wanted events included.
pub struct WantedSeasonRow {
    pub id: Uuid,
    pub show_id: Uuid,
    pub show_title: String,
    pub content_category: String,
    pub season_title: Option<String>,
    pub season_identifier: String,
    pub is_special: bool,
    pub season_images: Value,
    pub show_images: Value,
    pub statuses: Vec<String>,
    pub episodes: i64,
    pub episodes_with_file: i64,
    pub season_episodes: i64,
    pub updated_at: OffsetDateTime,
}

pub async fn seasons(pool: &PgPool, statuses: &[&str]) -> Result<Vec<WantedSeasonRow>> {
    let statuses: Vec<String> = statuses.iter().map(|s| s.to_string()).collect();
    let rows = sqlx::query_as!(
        WantedSeasonRow,
        r#"SELECT s.id, s.show_id, sh.title AS show_title,
                  sh.content_category, s.title AS season_title, s.season_identifier, s.is_special,
                  s.images AS season_images, sh.images AS show_images,
                  ARRAY_AGG(DISTINCT e.want_status) AS "statuses!",
                  COUNT(*) AS "episodes!",
                  COUNT(*) FILTER (WHERE EXISTS (
                      SELECT 1 FROM tv_episode_file_episodes efe WHERE efe.episode_id = e.id
                  )) AS "episodes_with_file!",
                  (SELECT COUNT(*) FROM tv_episodes all_e WHERE all_e.season_id = s.id) AS "season_episodes!",
                  MAX(e.updated_at) AS "updated_at!"
           FROM tv_episodes e
           JOIN tv_seasons s ON s.id = e.season_id
           JOIN tv_shows sh ON sh.id = s.show_id
           WHERE e.want_status = ANY($1)           GROUP BY s.id, sh.id"#,
        &statuses,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

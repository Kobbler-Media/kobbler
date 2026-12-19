//! How long an episode or film is listed as running, and when a film is out at home. Kobload
//! tells fakes and cinema recordings apart with them.

use std::collections::HashMap;

use sqlx::{Executor, Postgres};
use uuid::Uuid;

use super::Result;
use crate::video_metadata::release_dates::{ReleaseDatesByRegion, home_release};

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct FilmListing {
    pub runtime_minutes: Option<u32>,
    pub home_release_date: Option<String>,
}

impl FilmListing {
    pub fn new(runtime: Option<i32>, release_dates: &ReleaseDatesByRegion) -> Self {
        Self {
            runtime_minutes: minutes(runtime),
            home_release_date: home_release(release_dates),
        }
    }
}

pub fn minutes(runtime: Option<i32>) -> Option<u32> {
    runtime
        .and_then(|m| u32::try_from(m).ok())
        .filter(|m| *m > 0)
}

pub async fn film<'e, E>(exec: E, movie_id: Uuid) -> Result<FilmListing>
where
    E: Executor<'e, Database = Postgres>,
{
    let row = sqlx::query!(
        "SELECT runtime, release_dates FROM movies WHERE id = $1",
        movie_id,
    )
    .fetch_optional(exec)
    .await?;
    Ok(row.map_or_else(FilmListing::default, |r| {
        let dates = serde_json::from_value(r.release_dates).unwrap_or_default();
        FilmListing::new(r.runtime, &dates)
    }))
}

/// An episode with no length of its own takes the show's usual one.
pub async fn episode<'e, E>(exec: E, episode_id: Uuid) -> Result<Option<u32>>
where
    E: Executor<'e, Database = Postgres>,
{
    let runtime = sqlx::query_scalar!(
        "SELECT COALESCE(NULLIF(e.runtime, 0), sh.runtime)
         FROM tv_episodes e
         JOIN tv_seasons s ON s.id = e.season_id
         JOIN tv_shows sh ON sh.id = s.show_id
         WHERE e.id = $1",
        episode_id,
    )
    .fetch_optional(exec)
    .await?;
    Ok(minutes(runtime.flatten()))
}

pub async fn episodes_of_show<'e, E>(exec: E, show_id: Uuid) -> Result<HashMap<Uuid, u32>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        "SELECT e.id, COALESCE(NULLIF(e.runtime, 0), sh.runtime) AS runtime
         FROM tv_episodes e
         JOIN tv_seasons s ON s.id = e.season_id
         JOIN tv_shows sh ON sh.id = s.show_id
         WHERE sh.id = $1",
        show_id,
    )
    .fetch_all(exec)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|r| Some((r.id, minutes(r.runtime)?)))
        .collect())
}

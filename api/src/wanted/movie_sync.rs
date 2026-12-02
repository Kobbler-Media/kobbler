//! Keeps a movie's want and its Kobload pattern in step. Kobload measures
//! upgrades against what it imported, so a pattern is only right while the
//! film is wanted, or while the library still holds the file it upgrades.

use nats_jobs::{JobContext, Publisher};
use serde_json::json;
use sqlx::PgPool;
use tracing::warn;
use uuid::Uuid;

use super::SOURCE_SYSTEM;
use crate::repositories::{movie_files, movies};

pub const ACTIVE_STATUSES: [&str; 5] = [
    "wanted",
    "searching",
    "downloading",
    "watching",
    "search_failed",
];

pub fn is_active(want_status: &str) -> bool {
    ACTIVE_STATUSES.contains(&want_status)
}

pub fn should_have_pattern(want_status: &str, has_file: bool) -> bool {
    is_active(want_status) || (want_status == "imported" && has_file)
}

pub async fn queue_want(pool: &PgPool, publisher: &Publisher, movie_id: Uuid) -> bool {
    if crate::jobs::has_active_job(pool, "movie_want", "movie_id", &movie_id.to_string())
        .await
        .unwrap_or(false)
    {
        return false;
    }
    match crate::jobs::enqueue_routine(
        pool,
        publisher,
        "movie_want",
        json!({ "movie_id": movie_id }),
        JobContext::for_entity("movie", movie_id, "Wanting movie".to_string()),
    )
    .await
    {
        Ok(_) => true,
        Err(e) => {
            warn!(movie_id = %movie_id, error = %e, "Failed to enqueue movie_want");
            false
        }
    }
}

pub async fn drop_pattern(publisher: &Publisher, movie_id: Uuid) {
    let delete = nats_jobs::WatchPatternDelete {
        source_system: SOURCE_SYSTEM.to_string(),
        source_id: movie_id.to_string(),
    };
    if let Err(e) = publisher
        .enqueue_job("kobload", "watch_pattern_delete", json!(delete))
        .await
    {
        warn!(movie_id = %movie_id, error = %e, "Failed to drop the movie's Kobload pattern");
    }
}

/// A film that loses its last file is wanted again if it was wanted; otherwise
/// its upgrade watch has nothing left to upgrade and ends.
pub async fn on_file_removed(
    pool: &PgPool,
    publisher: &Publisher,
    movie_id: Uuid,
) -> crate::repositories::Result<()> {
    if movie_files::count_by_movie(pool, movie_id).await? > 0 {
        return Ok(());
    }
    let Some(movie) = movies::get(pool, movie_id).await? else {
        return Ok(());
    };
    if is_active(&movie.want_status) {
        movies::set_want_status(pool, movie_id, "wanted").await?;
        queue_want(pool, publisher, movie_id).await;
    } else {
        if movie.want_status == "imported" {
            movies::set_want_status(pool, movie_id, "none").await?;
        }
        drop_pattern(publisher, movie_id).await;
    }
    Ok(())
}

//! Keeps a movie's want and its Kobload pattern in step.

use nats_jobs::{JobContext, Publisher};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use super::want_sync::{self, is_active};
use crate::repositories::{movie_files, movies};

pub fn should_have_pattern(want_status: &str, has_file: bool) -> bool {
    want_sync::should_have_pattern(want_status, has_file, "imported")
}

pub async fn queue_want(pool: &PgPool, publisher: &Publisher, movie_id: Uuid) -> bool {
    want_sync::queue(
        pool,
        publisher,
        "movie_want",
        ("movie_id", movie_id),
        json!({ "movie_id": movie_id }),
        JobContext::for_entity("movie", movie_id, "Wanting movie".to_string()),
    )
    .await
}

pub async fn drop_pattern(publisher: &Publisher, movie_id: Uuid) {
    want_sync::drop_pattern(publisher, movie_id.to_string()).await;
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

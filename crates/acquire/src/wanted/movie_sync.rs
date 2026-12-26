//! Keeps a movie's want and its Kobload pattern in step.

use nats_jobs::{JobContext, MediaWant, Publisher};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use super::want_sync::{self, is_active};
use kobbler_db::repositories::movie_files::MovieFileRow;
use kobbler_db::repositories::{listed_lengths, movie_files, movies};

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

/// Home release dates are often announced after a film is wanted, and Kobload turns cams away
/// by them.
pub async fn listing_changed(pool: &PgPool, movie_id: Uuid, sent: &MediaWant) -> bool {
    let MediaWant::Movie {
        runtime_minutes,
        home_release_date,
        ..
    } = sent
    else {
        return false;
    };
    listed_lengths::film(pool, movie_id).await.is_ok_and(|now| {
        now.runtime_minutes != *runtime_minutes || now.home_release_date != *home_release_date
    })
}

pub async fn drop_pattern(publisher: &Publisher, movie_id: Uuid) {
    want_sync::drop_pattern(publisher, movie_id.to_string()).await;
}

/// A film that loses its last file is wanted again if it was wanted; otherwise
/// its upgrade watch has nothing left to upgrade and ends. The watch also ends with the
/// download it would upgrade, or the next upgrade would bring that back.
pub async fn on_file_removed(
    pool: &PgPool,
    publisher: &Publisher,
    removed: &MovieFileRow,
) -> kobbler_db::repositories::Result<()> {
    let movie_id = removed.movie_id;
    let left = movie_files::list_by_movie(pool, movie_id).await?;
    if !left.is_empty() && (!is_download(removed) || left.iter().any(is_download)) {
        return Ok(());
    }
    let Some(movie) = movies::get(pool, movie_id).await? else {
        return Ok(());
    };
    if is_active(&movie.want_status) {
        if !left.is_empty() {
            return Ok(());
        }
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

fn is_download(file: &MovieFileRow) -> bool {
    file.source_type.as_deref() == Some("kobload")
}

pub async fn on_file_returned(
    pool: &PgPool,
    publisher: &Publisher,
    movie_id: Uuid,
) -> kobbler_db::repositories::Result<()> {
    if let Some(movie) = movies::get(pool, movie_id).await?
        && is_active(&movie.want_status)
    {
        movies::set_want_status(pool, movie_id, "none").await?;
        drop_pattern(publisher, movie_id).await;
    }
    Ok(())
}

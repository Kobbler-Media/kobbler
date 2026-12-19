//! Bars baked into a disc's extras. There is no trickplay of an extra to read, so a few
//! frames of each are read through its playlist.

use crate::media_cache::picture_area;
use kobbler_db::repositories::disc_titles;
use sqlx::PgPool;
use std::path::Path;
use uuid::Uuid;

pub async fn check_extras(
    pool: &PgPool,
    movie_file_id: Uuid,
    disc: &Path,
) -> kobbler_db::repositories::Result<()> {
    for title in disc_titles::list_needing_picture(pool, movie_file_id).await? {
        let source = kobbler_db::media_types::media_input(disc, Some(title.playlist));
        let area =
            picture_area::check_source(&source.to_string_lossy(), title.duration_seconds).await;
        disc_titles::record_picture(pool, movie_file_id, title.playlist, area).await?;
    }
    Ok(())
}

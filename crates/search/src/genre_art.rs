//! A picture for each genre on Discover: the backdrop of a popular title that is mostly that.

use std::collections::{BTreeMap, HashSet};

use kobbler_core::sections::SectionSet;
use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_metadata::video_metadata::tmdb::title_lists::TitleList;
use serde_json::json;
use sqlx::PgPool;
use time::{Duration, OffsetDateTime};

use crate::discover_items::DiscoverItem;
use crate::list_params::{ListParams, Usual};
use crate::title_lists::{self, Cursor, GENRES, Genre};

const PROVIDER: &str = "genre_art";
/// Long enough that people learn the pictures.
const TTL: Duration = Duration::days(30);
const TITLES_READ: usize = 40;

/// Each genre's picture by its name, as TMDB has it.
pub async fn sources(pool: &PgPool) -> BTreeMap<String, String> {
    metadata_cache::list_by_provider(pool, PROVIDER)
        .await
        .unwrap_or_else(|e| {
            tracing::warn!("Failed to read the genre pictures: {e}");
            vec![]
        })
        .into_iter()
        .filter_map(|(genre, src)| Some((genre, src.as_str()?.to_string())))
        .collect()
}

/// Finds a picture for the genres without one. Returns what went wrong.
pub async fn refresh(pool: &PgPool, tmdb: &TmdbProvider, usual: &Usual) -> Vec<String> {
    let held = sources(pool).await;
    let mut taken: HashSet<String> = held.values().cloned().collect();
    let mut errors = vec![];
    for genre in GENRES.iter().filter(|g| !held.contains_key(g.name)) {
        match popular(pool, tmdb, usual, genre).await {
            Ok(titles) => {
                let Some(src) = picture(genre, &titles, &taken) else {
                    continue;
                };
                let expires = OffsetDateTime::now_utc() + TTL;
                if let Err(e) =
                    metadata_cache::set(pool, PROVIDER, genre.name, &json!(src), expires).await
                {
                    errors.push(format!("Failed to keep a picture for {}: {e}", genre.name));
                }
                taken.insert(src);
            }
            Err(e) => errors.push(format!("TMDB titles for {}: {e}", genre.name)),
        }
    }
    errors
}

async fn popular(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    usual: &Usual,
    genre: &Genre,
) -> Result<Vec<DiscoverItem>, String> {
    let params = ListParams {
        genre: Some(genre.name.into()),
        ..Default::default()
    };
    let filter = params.filter(TitleList::Popular, usual, SectionSet::ALL)?;
    title_lists::list(pool, tmdb, &filter, Cursor::START, TITLES_READ)
        .await
        .map(|found| found.items)
        .map_err(|e| e.to_string())
}

/// TMDB puts a title's main genre first. One title stands for one genre only.
fn picture(genre: &Genre, titles: &[DiscoverItem], taken: &HashSet<String>) -> Option<String> {
    let names = genre.names();
    let place = |item: &DiscoverItem| {
        item.genres
            .iter()
            .position(|g| names.contains(&g.as_str()))
            .unwrap_or(usize::MAX)
    };
    titles
        .iter()
        .filter_map(|item| Some((place(item), tile_size(item.backdrop_url.as_deref()?))))
        .filter(|(_, src)| !taken.contains(src))
        .min_by_key(|(place, _)| *place)
        .map(|(_, src)| src)
}

fn tile_size(src: &str) -> String {
    src.replace("/w1280/", "/w780/")
}

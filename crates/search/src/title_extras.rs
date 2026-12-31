//! Related titles, film series, trailer and scores for a title page, kept so that opening a page
//! again asks nobody.

use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::video_metadata::VideoProviderError;
use kobbler_metadata::video_metadata::omdb::{self, Scores};
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_metadata::video_metadata::tmdb::title_extras::TitleExtras;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;
use sqlx::PgPool;
use std::collections::HashSet;
use time::{Duration, OffsetDateTime};
use tracing::warn;

use crate::discover_items::{DiscoverItem, movie_to_discover_item, tv_to_discover_item};

const EXTRAS_CACHE: &str = "title_extras";
const SCORES_CACHE: &str = "title_scores";
const TTL: Duration = Duration::days(7);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum TitleKind {
    Movie,
    Tv,
}

#[derive(Serialize, Deserialize)]
pub struct Extras {
    /// Recommended first, then similar, each title once.
    pub related: Vec<DiscoverItem>,
    pub collection: Option<Series>,
    pub trailer: Option<TrailerLink>,
    pub imdb_id: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct Series {
    pub name: String,
    pub items: Vec<DiscoverItem>,
}

#[derive(Serialize, Deserialize)]
pub struct TrailerLink {
    pub youtube_id: String,
    pub name: String,
}

pub async fn extras(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    kind: TitleKind,
    tmdb_id: &str,
) -> Result<Extras, VideoProviderError> {
    let key = match kind {
        TitleKind::Movie => format!("movie:{tmdb_id}"),
        TitleKind::Tv => format!("tv:{tmdb_id}"),
    };
    if let Some(held) = held(pool, EXTRAS_CACHE, &key).await {
        return Ok(held);
    }
    let fetched = match kind {
        TitleKind::Movie => {
            let found = tmdb.movie_extras(tmdb_id).await?;
            let collection = match found.collection_id {
                Some(id) => {
                    let series = tmdb.collection(id).await?;
                    Some(Series {
                        name: series.name,
                        items: series
                            .films
                            .into_iter()
                            .map(movie_to_discover_item)
                            .collect(),
                    })
                }
                None => None,
            };
            Extras {
                collection,
                ..gather(found, movie_to_discover_item)
            }
        }
        TitleKind::Tv => gather(tmdb.tv_extras(tmdb_id).await?, tv_to_discover_item),
    };
    keep(pool, EXTRAS_CACHE, &key, &fetched).await;
    Ok(fetched)
}

/// The page does without them when OMDb is off or fails.
pub async fn scores(pool: &PgPool, imdb_id: &str) -> Option<Scores> {
    if let Some(held) = held(pool, SCORES_CACHE, imdb_id).await {
        return Some(held);
    }
    match omdb::scores(pool, imdb_id).await {
        Ok(Some(scores)) => {
            keep(pool, SCORES_CACHE, imdb_id, &scores).await;
            Some(scores)
        }
        Ok(None) => None,
        Err(e) => {
            // reqwest names the URL in its errors, and the key is part of it.
            let e = e.downcast::<reqwest::Error>().map_or_else(
                |other| other.to_string(),
                |http| http.without_url().to_string(),
            );
            warn!("OMDb scores for {imdb_id}: {e}");
            None
        }
    }
}

fn gather<T>(found: TitleExtras<T>, to_item: fn(T) -> DiscoverItem) -> Extras {
    let mut seen = HashSet::new();
    Extras {
        related: found
            .recommendations
            .into_iter()
            .chain(found.similar)
            .map(to_item)
            .filter(|item| seen.insert(item.provider_id.clone()))
            .collect(),
        collection: None,
        trailer: found.trailer.map(|t| TrailerLink {
            youtube_id: t.youtube_id,
            name: t.name,
        }),
        imdb_id: found.imdb_id,
    }
}

async fn held<T: DeserializeOwned>(pool: &PgPool, cache: &str, key: &str) -> Option<T> {
    let value = metadata_cache::get(pool, cache, key).await.ok()??;
    serde_json::from_value(value).ok()
}

async fn keep<T: Serialize>(pool: &PgPool, cache: &str, key: &str, value: &T) {
    let expires = OffsetDateTime::now_utc() + TTL;
    if let Err(e) = metadata_cache::set(pool, cache, key, &json!(value), expires).await {
        warn!("Failed to cache {cache} {key}: {e}");
    }
}

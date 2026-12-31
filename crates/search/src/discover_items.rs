//! Titles offered on Discover, and what the library already has of them.

use kobbler_db::library_status::{
    LibraryStatus, batch_movie_status, batch_tv_status, titles_on_disk, titles_wanted,
};
use kobbler_metadata::discover_art::art_url;
use kobbler_metadata::video_metadata::types::{MovieResult, TvShowResult};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

/// Normalized item stored in the discover cache.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoverItem {
    pub provider: String,
    pub provider_id: String,
    pub media_type: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    /// `YYYY-MM-DD`; New Releases and the lists behind "See all" know it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub release_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub poster_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backdrop_url: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub genres: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rating: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rating_count: Option<i32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub authors: Vec<String>,
    #[serde(default)]
    pub identifiers: Value,
}

pub fn movie_to_discover_item(m: MovieResult) -> DiscoverItem {
    DiscoverItem {
        provider: "tmdb".into(),
        provider_id: m.provider_id.clone(),
        media_type: "movie".into(),
        title: m.title,
        year: m.year.map(|y| y as i32),
        release_date: None,
        description: m.description,
        poster_url: m.poster_url,
        backdrop_url: m.backdrop_url,
        genres: m.genres,
        rating: m.rating,
        rating_count: m.rating_count,
        authors: vec![],
        identifiers: serde_json::to_value(&m.identifiers).unwrap_or_default(),
    }
}

pub fn tv_to_discover_item(s: TvShowResult) -> DiscoverItem {
    DiscoverItem {
        provider: "tmdb".into(),
        provider_id: s.provider_id.clone(),
        media_type: "tv".into(),
        title: s.title,
        year: s.year.map(|y| y as i32),
        release_date: None,
        description: s.description,
        poster_url: s.poster_url,
        backdrop_url: s.backdrop_url,
        genres: s.genres,
        rating: s.rating,
        rating_count: s.rating_count,
        authors: vec![],
        identifiers: serde_json::to_value(&s.identifiers).unwrap_or_default(),
    }
}

/// Cache provider type used for all discover lists.
pub const DISCOVER_PROVIDER: &str = "discover";

/// A section of discover content with metadata for display ordering.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoverSection {
    pub title: String,
    pub section_key: String,
    pub sort_order: i32,
    /// Built from rating- and genre-filtered queries, and the only shelves a Kids profile gets.
    #[serde(default)]
    pub kids: bool,
    pub items: Vec<DiscoverItem>,
}

/// A discover item with library status merged in.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoverItemWithStatus {
    #[serde(flatten)]
    pub item: DiscoverItem,
    /// UUID of the library entity if it exists.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub library_id: Option<Uuid>,
    /// Current want status if in library.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub want_status: Option<String>,
    /// Whether the item is in the user's library.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_in_library: Option<bool>,
}

pub fn title_key(item: &DiscoverItem) -> (String, String) {
    (item.media_type.clone(), item.provider_id.clone())
}

/// What a person already dealt with, to leave out of what is offered to them.
#[derive(Debug, Clone, Copy)]
pub struct LeaveOut {
    /// Titles there is a file of.
    pub owned: bool,
    /// Titles on their way.
    pub wanted: bool,
}

impl LeaveOut {
    /// Titles stay when the library can't be asked.
    pub async fn apply(self, pool: &sqlx::PgPool, items: &mut Vec<DiscoverItem>) {
        let mut gone = HashSet::new();
        if self.owned {
            let (movies, shows) = ids_by_kind(items.iter());
            match titles_on_disk(pool, &movies, &shows).await {
                Ok(owned) => gone.extend(owned),
                Err(e) => tracing::warn!("Failed to look up which titles are on disk: {e}"),
            }
        }
        if self.wanted {
            gone.extend(wanted_among(pool, items.iter()).await);
        }
        items.retain(|item| !gone.contains(&title_key(item)));
    }
}

/// Empty when the library can't be asked.
pub async fn wanted_among<'a>(
    pool: &sqlx::PgPool,
    items: impl Iterator<Item = &'a DiscoverItem>,
) -> HashSet<(String, String)> {
    let (movies, shows) = ids_by_kind(items);
    titles_wanted(pool, &movies, &shows)
        .await
        .unwrap_or_else(|e| {
            tracing::warn!("Failed to look up which titles are wanted: {e}");
            HashSet::new()
        })
}

fn ids_by_kind<'a>(items: impl Iterator<Item = &'a DiscoverItem>) -> (Vec<String>, Vec<String>) {
    let (mut movies, mut shows) = (vec![], vec![]);
    for item in items {
        match item.media_type.as_str() {
            "movie" => movies.push(item.provider_id.clone()),
            "tv" => shows.push(item.provider_id.clone()),
            _ => {}
        }
    }
    (movies, shows)
}

pub async fn attach_status(
    pool: &sqlx::PgPool,
    items: Vec<DiscoverItem>,
) -> Vec<DiscoverItemWithStatus> {
    let ids_of = |media_type: &str| -> Vec<String> {
        items
            .iter()
            .filter(|i| i.media_type == media_type)
            .filter_map(|i| extract_tmdb_id(&i.identifiers))
            .collect()
    };
    let movie_status = batch_movie_status(pool, &ids_of("movie")).await;
    let tv_status = batch_tv_status(pool, &ids_of("tv")).await;
    items
        .into_iter()
        .map(|item| with_status(item, &movie_status, &tv_status))
        .collect()
}

pub fn with_status(
    mut item: DiscoverItem,
    movie_status: &HashMap<String, LibraryStatus>,
    tv_status: &HashMap<String, LibraryStatus>,
) -> DiscoverItemWithStatus {
    item.poster_url = item.poster_url.as_deref().map(art_url);
    item.backdrop_url = item.backdrop_url.as_deref().map(art_url);
    let status = extract_tmdb_id(&item.identifiers).and_then(|id| match item.media_type.as_str() {
        "movie" => movie_status.get(&id),
        "tv" => tv_status.get(&id),
        _ => None,
    });
    DiscoverItemWithStatus {
        library_id: status.map(|s| s.id),
        want_status: status.and_then(|s| s.want_status.clone()),
        is_in_library: status.and_then(|s| s.is_in_library),
        item,
    }
}

pub fn extract_tmdb_id(identifiers: &Value) -> Option<String> {
    identifiers
        .get("tmdb_id")
        .and_then(|v| v.as_str())
        .map(String::from)
}

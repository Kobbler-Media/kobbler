//! Identify: one search across every metadata provider for a domain, with the
//! same title from several providers folded into one result.

pub mod merge;

use std::collections::BTreeMap;

use futures::future::join_all;
use serde::Serialize;
use sqlx::PgPool;

use crate::metadata::types::Capability;
use crate::metadata::{MetadataQuery, MetadataResult, ProviderRegistry};
use crate::video_metadata::types::{TvShowResult, VideoCapability, VideoIdentifiers};
use crate::video_metadata::{MovieQuery, TvQuery, VideoProviderRegistry};
use kobbler_db::library_status::{batch_league_status, batch_movie_status, batch_tv_status};
use merge::{Hit, Kind, Merged};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Domain {
    Video,
    Books,
    Sports,
}

#[derive(Debug, Serialize)]
pub struct ProviderOption {
    pub id: String,
    pub label: String,
}

/// The provider that can search for a league by name.
const LEAGUE_PROVIDER: &str = "thesportsdb";

/// Sports providers answer TV searches with leagues, which are never what a
/// title search wants.
const SPORT_PROVIDERS: &[&str] = &["thesportsdb", "pulselive", "jolpica", "worldsbk"];

fn wanted(id: &str, only: Option<&[String]>) -> bool {
    only.is_none_or(|o| o.iter().any(|s| s == id))
}

fn ids_with(
    mut ids: BTreeMap<String, String>,
    provider: &str,
    provider_id: &str,
) -> BTreeMap<String, String> {
    if !provider_id.is_empty() {
        ids.entry(format!("{provider}_id"))
            .or_insert_with(|| provider_id.to_string());
    }
    ids
}

fn video_ids(i: &VideoIdentifiers) -> BTreeMap<String, String> {
    [
        ("tmdb_id", &i.tmdb_id),
        ("imdb_id", &i.imdb_id),
        ("tvdb_id", &i.tvdb_id),
        ("tvmaze_id", &i.tvmaze_id),
    ]
    .into_iter()
    .filter_map(|(k, v)| {
        v.as_ref()
            .filter(|v| !v.is_empty())
            .map(|v| (k.to_string(), v.clone()))
    })
    .collect()
}

async fn league_providers(pool: &PgPool) -> Vec<ProviderOption> {
    let registry = VideoProviderRegistry::new(pool.clone());
    registry
        .get_all_providers()
        .await
        .into_iter()
        .filter(|p| p.enabled && p.provider_type == LEAGUE_PROVIDER)
        .filter_map(|p| {
            let info = registry.get_provider_info(&p.provider_type)?;
            Some(ProviderOption {
                id: p.provider_type,
                label: info.display_name.to_string(),
            })
        })
        .collect()
}

pub async fn video_providers(pool: &PgPool) -> Vec<ProviderOption> {
    let registry = VideoProviderRegistry::new(pool.clone());
    let mut stored = registry.get_all_providers().await;
    stored.sort_by_key(|p| p.priority);
    stored
        .into_iter()
        .filter(|p| p.enabled && !SPORT_PROVIDERS.contains(&p.provider_type.as_str()))
        .filter_map(|p| {
            let info = registry.get_provider_info(&p.provider_type)?;
            let caps = &info.capabilities;
            (caps.has(VideoCapability::MovieSearch) || caps.has(VideoCapability::TvSearch)).then(
                || ProviderOption {
                    id: p.provider_type,
                    label: info.display_name.to_string(),
                },
            )
        })
        .collect()
}

fn show_hit(kind: Kind, r: TvShowResult, rank: usize) -> Hit {
    Hit {
        kind: Some(kind),
        identifiers: ids_with(video_ids(&r.identifiers), &r.provider, &r.provider_id),
        provider: r.provider,
        provider_id: r.provider_id,
        title: r.title,
        year: r.year.map(i32::from),
        description: r.description,
        art: r.poster_url,
        byline: r.network,
        rank,
        ..Default::default()
    }
}

async fn league_hits(pool: &PgPool, q: &str, providers: &[ProviderOption]) -> Vec<Hit> {
    let registry = VideoProviderRegistry::new(pool.clone());
    let query = TvQuery {
        title: q.to_string(),
        ..Default::default()
    };
    join_all(
        providers
            .iter()
            .map(|p| registry.search_tv(&query, Some(&p.id))),
    )
    .await
    .into_iter()
    .flat_map(|o| o.results.into_iter().enumerate())
    .map(|(rank, r)| show_hit(Kind::League, r, rank))
    .collect()
}

async fn video_hits(pool: &PgPool, q: &str, providers: &[ProviderOption]) -> Vec<Hit> {
    let registry = VideoProviderRegistry::new(pool.clone());
    let movie_q = MovieQuery {
        title: q.to_string(),
        year: None,
    };
    let tv_q = TvQuery {
        title: q.to_string(),
        ..Default::default()
    };
    let per_provider = join_all(providers.iter().map(|p| {
        let (registry, movie_q, tv_q) = (&registry, &movie_q, &tv_q);
        async move {
            let (tv, movies) = futures::join!(
                registry.search_tv(tv_q, Some(&p.id)),
                registry.search_movies(movie_q, Some(&p.id))
            );
            let tv = tv
                .results
                .into_iter()
                .enumerate()
                .map(|(rank, r)| show_hit(Kind::Tv, r, rank));
            let movies = movies.results.into_iter().enumerate().map(|(rank, r)| Hit {
                kind: Some(Kind::Movie),
                identifiers: ids_with(video_ids(&r.identifiers), &r.provider, &r.provider_id),
                byline: (!r.genres.is_empty()).then(|| {
                    r.genres
                        .iter()
                        .take(2)
                        .cloned()
                        .collect::<Vec<_>>()
                        .join(", ")
                }),
                provider: r.provider,
                provider_id: r.provider_id,
                title: r.title,
                year: r.year.map(i32::from),
                description: r.description,
                art: r.poster_url,
                rank,
                ..Default::default()
            });
            tv.chain(movies).collect::<Vec<_>>()
        }
    }))
    .await;
    per_provider.into_iter().flatten().collect()
}

pub async fn book_providers(pool: &PgPool, asin: bool) -> Vec<ProviderOption> {
    let registry = ProviderRegistry::new(pool.clone());
    let mut stored = registry.get_all_providers().await;
    stored.sort_by_key(|p| p.priority);
    let needs = if asin {
        Capability::AsinLookup
    } else {
        Capability::TitleSearch
    };
    stored
        .into_iter()
        .filter(|p| p.enabled)
        .filter_map(|p| {
            let info = registry.get_provider_info(&p.provider_type)?;
            info.capabilities.has(needs).then(|| ProviderOption {
                id: p.provider_type,
                label: info.display_name.to_string(),
            })
        })
        .collect()
}

fn book_hit(r: MetadataResult, rank: usize) -> Hit {
    let mut ids: BTreeMap<String, String> = r
        .identifiers
        .as_object()
        .map(|o| {
            o.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default();
    if let Some(isbn) = r.isbn.as_ref().filter(|s| !s.is_empty()) {
        ids.insert("isbn".into(), isbn.clone());
    }
    if let Some(asin) = r.asin.as_ref().filter(|s| !s.is_empty()) {
        ids.insert("asin".into(), asin.clone());
    }
    let recording = r.narrator.is_some() || r.duration_seconds.is_some();
    Hit {
        kind: Some(if recording {
            Kind::Audiobook
        } else {
            Kind::Book
        }),
        identifiers: ids_with(ids, &r.provider, r.external_id.as_deref().unwrap_or("")),
        provider_id: r.external_id.unwrap_or_default(),
        year: r
            .publish_date
            .as_deref()
            .and_then(|d| d.get(..4))
            .and_then(|y| y.parse().ok()),
        byline: (!r.authors.is_empty()).then(|| r.authors.join(", ")),
        authors: r.authors,
        provider: r.provider,
        title: r.title,
        description: r.description,
        art: r.cover_url,
        narrator: r.narrator,
        duration_seconds: r.duration_seconds,
        page_count: r.page_count,
        rank,
    }
}

/// An Audible ASIN typed into the box looks the recording up directly.
pub fn as_asin(q: &str) -> Option<String> {
    let up = q.trim().to_uppercase();
    (up.len() == 10 && up.starts_with('B') && up.chars().all(|c| c.is_ascii_alphanumeric()))
        .then_some(up)
}

async fn book_hits(pool: &PgPool, q: &str, providers: &[ProviderOption]) -> Vec<Hit> {
    let registry = ProviderRegistry::new(pool.clone());
    let query = match as_asin(q) {
        Some(asin) => MetadataQuery {
            asin: Some(asin),
            ..Default::default()
        },
        None => MetadataQuery {
            title: Some(q.to_string()),
            ..Default::default()
        },
    };
    let per_provider = join_all(
        providers
            .iter()
            .map(|p| registry.search(&query, Some(&p.id))),
    )
    .await;
    per_provider
        .into_iter()
        .flat_map(|o| {
            o.results
                .into_iter()
                .enumerate()
                .map(|(rank, r)| book_hit(r, rank))
        })
        .collect()
}

pub struct Search<'a> {
    pub q: &'a str,
    pub domain: Domain,
    pub filter: merge::Filter,
    pub only: Option<&'a [String]>,
}

pub struct Outcome {
    pub providers: Vec<ProviderOption>,
    pub results: Vec<Merged>,
}

pub async fn search(pool: &PgPool, s: Search<'_>) -> Outcome {
    let providers = match s.domain {
        Domain::Video => video_providers(pool).await,
        Domain::Books => book_providers(pool, as_asin(s.q).is_some()).await,
        Domain::Sports => league_providers(pool).await,
    };
    let asked: Vec<ProviderOption> = providers
        .iter()
        .filter(|p| wanted(&p.id, s.only))
        .map(|p| ProviderOption {
            id: p.id.clone(),
            label: p.label.clone(),
        })
        .collect();
    let hits = match s.domain {
        Domain::Video => video_hits(pool, s.q, &asked).await,
        Domain::Books => book_hits(pool, s.q, &asked).await,
        Domain::Sports => league_hits(pool, s.q, &asked).await,
    };
    let mut results: Vec<Merged> = merge::merge(hits)
        .into_iter()
        .filter(|m| s.filter.keeps(m))
        .collect();
    attach_library_ids(pool, &mut results).await;
    Outcome { providers, results }
}

async fn attach_library_ids(pool: &PgPool, results: &mut [Merged]) {
    let id_key = |kind: Kind| match kind {
        Kind::League => "thesportsdb_id",
        _ => "tmdb_id",
    };
    let ids = |kind: Kind| -> Vec<String> {
        results
            .iter()
            .filter(|m| m.kind == kind)
            .filter_map(|m| m.identifiers.get(id_key(kind)).cloned())
            .collect()
    };
    let (movies, shows, leagues) = (ids(Kind::Movie), ids(Kind::Tv), ids(Kind::League));
    let (movies, shows, leagues) = futures::join!(
        batch_movie_status(pool, &movies),
        batch_tv_status(pool, &shows),
        batch_league_status(pool, &leagues)
    );
    for m in results.iter_mut() {
        let found = match m.kind {
            Kind::Movie => &movies,
            Kind::Tv => &shows,
            Kind::League => &leagues,
            Kind::Book | Kind::Audiobook => continue,
        };
        m.library_id = m
            .identifiers
            .get(id_key(m.kind))
            .and_then(|id| found.get(id))
            .map(|s| s.id);
    }
}

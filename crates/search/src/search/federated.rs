//! The search across every kind of thing at once. Each kind is asked for separately, so a
//! library of 25,000 books cannot crowd out the three films of the same name, and the answers
//! are merged by relevance.

use futures::{future::try_join_all, try_join};
use meilisearch_sdk::client::Client;
use meilisearch_sdk::indexes::Index;
use meilisearch_sdk::request::HttpClient;
use meilisearch_sdk::search::{FederatedMultiSearchResponse, FederationOptions, SearchQuery};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use tracing::warn;

use super::backend::{SearchError, UnifiedSearchRequest};
use super::semantic::SemanticQuery;
use super::{SearchHit, UnifiedSearchResponse, indexes, sections, semantic};
use crate::title_filter::TitleFilter;

/// How many times its own quota a kind may fill when the search is not narrowed to kinds, if
/// the others leave room.
const FILL: usize = 5;
/// How many quotas the whole answer holds when the search is not narrowed to kinds.
const QUOTAS: usize = 10;

struct Kind {
    /// [`SearchHit::type_name`] of what it finds.
    name: &'static str,
    index: &'static str,
    weight: f32,
    filter: Option<&'static str>,
}

impl Kind {
    const fn new(name: &'static str, index: &'static str, weight: f32) -> Self {
        Self {
            name,
            index,
            weight,
            filter: None,
        }
    }

    const fn only(mut self, filter: &'static str) -> Self {
        self.filter = Some(filter);
        self
    }

    fn filter_for(&self, request: &UnifiedSearchRequest<'_>) -> Option<String> {
        let format = (self.index == indexes::BOOKS)
            .then(|| sections::book_filter(request.sections))
            .flatten();
        let parts: Vec<String> = [self.filter, format]
            .into_iter()
            .flatten()
            .map(str::to_string)
            .chain(request.titles.map(TitleFilter::meili))
            .collect();
        (!parts.is_empty()).then(|| parts.join(" AND "))
    }
}

/// Films and shows outrank the books they were made from; seasons and episodes carry their
/// show's name in several fields, so they are held below the show itself.
///
/// Left out: transcripts and guide programmes, which match nearly anything, and settings,
/// which have a role-filtered search of their own.
const KINDS: [Kind; 14] = [
    Kind::new("book", indexes::BOOKS, 1.0).only("ingest_status IS NULL"),
    Kind::new("ingest", indexes::BOOKS, 1.0).only("ingest_status IS NOT NULL"),
    Kind::new("author", indexes::AUTHORS, 1.0),
    Kind::new("series", indexes::SERIES, 1.0),
    Kind::new("genre", indexes::GENRES, 1.0),
    Kind::new("page", indexes::PAGES, 1.0),
    Kind::new("command", indexes::COMMANDS, 1.0),
    Kind::new("movie", indexes::MOVIES, 1.2),
    Kind::new("tv_show", indexes::TV_SHOWS, 1.3),
    Kind::new("tv_season", indexes::TV_SEASONS, 0.8),
    Kind::new("tv_episode", indexes::TV_EPISODES, 0.7),
    Kind::new("person", indexes::PEOPLE, 1.0),
    Kind::new("iptv_channel", indexes::IPTV_CHANNELS, 1.0),
    Kind::new("livetv_channel", indexes::LIVETV_CHANNELS, 1.0),
];

/// Counted besides a kind's own total: a client lists ebooks and audiobooks apart, and they
/// share an index.
const BOOK_FORMATS: [(&str, &str); 2] = [
    ("audiobook", "has_audiobook = true"),
    (
        "audiobook_only",
        "has_audiobook = true AND has_ebook = false",
    ),
];

/// A hit only the vector half found, scoring under the floor. Keyword hits are
/// never dropped: their details carry the keyword ranking rules, not `vectorSort`.
fn is_weak_semantic_hit(details: Option<&serde_json::Map<String, Value>>) -> bool {
    details
        .and_then(|d| d.get("vectorSort"))
        .and_then(|v| v.get("similarity"))
        .and_then(Value::as_f64)
        .is_some_and(|similarity| similarity < semantic::semantic_hit_floor())
}

/// A kind's own query: keyword, or for titles with a `semantic` a hybrid against the summary
/// embedder.
fn main_query<'a, Http: HttpClient>(
    index: &'a Index<Http>,
    query: &'a str,
    filter: Option<&'a str>,
    semantic: Option<&'a SemanticQuery>,
) -> SearchQuery<'a, Http> {
    let mut search = index.search();
    search.with_query(query);
    if let Some(filter) = filter {
        search.with_filter(filter);
    }
    if let Some(semantic) = semantic {
        search
            .with_hybrid(semantic::DESCRIPTION_EMBEDDER, semantic.ratio)
            .with_vector(&semantic.vector)
            .with_show_ranking_score_details(true);
    }
    search.build()
}

/// The secondary, artwork-only query: pure vector, so it adds titles whose poster
/// matches without repeating the keyword half the summary query already ran.
fn poster_query<'a, Http: HttpClient>(
    index: &'a Index<Http>,
    query: &'a str,
    filter: Option<&'a str>,
    semantic: &'a SemanticQuery,
) -> SearchQuery<'a, Http> {
    let mut search = index.search();
    search
        .with_query(query)
        .with_hybrid(semantic::POSTER_EMBEDDER, 1.0)
        .with_vector(&semantic.vector)
        .with_show_ranking_score_details(true);
    if let Some(filter) = filter {
        search.with_filter(filter);
    }
    search.build()
}

struct Scored {
    score: f32,
    hit: SearchHit,
}

struct Found {
    kind: &'static str,
    hits: Vec<Scored>,
    /// The index had more rows than were asked of it.
    more: bool,
    /// How many rows the words match, by Meilisearch's estimate.
    total: usize,
    /// Totals of parts of the kind, by the name they are reported under.
    parts: Vec<(&'static str, usize)>,
}

async fn find(
    client: &Client,
    kind: &'static Kind,
    request: &UnifiedSearchRequest<'_>,
    limit: usize,
) -> Result<Found, SearchError> {
    let (found, parts) = try_join!(
        find_hits(client, kind, request, limit),
        count_parts(client, kind, request)
    )?;
    Ok(Found { parts, ..found })
}

async fn count_parts(
    client: &Client,
    kind: &'static Kind,
    request: &UnifiedSearchRequest<'_>,
) -> Result<Vec<(&'static str, usize)>, SearchError> {
    if kind.name != "book" {
        return Ok(Vec::new());
    }
    try_join_all(BOOK_FORMATS.iter().map(async |(name, format)| {
        let filter = match kind.filter_for(request) {
            Some(own) => format!("{own} AND {format}"),
            None => format.to_string(),
        };
        Ok((*name, count(client, kind, request, Some(&filter)).await?))
    }))
    .await
}

async fn find_hits(
    client: &Client,
    kind: &'static Kind,
    request: &UnifiedSearchRequest<'_>,
    limit: usize,
) -> Result<Found, SearchError> {
    let semantic = request
        .semantic
        .filter(|_| semantic::INDEXES.contains(&kind.index) && kind.name != "ingest");
    if semantic.is_none() {
        return run(client, kind, request, limit, None).await;
    }
    match run(client, kind, request, limit, semantic).await {
        Ok(found) => Ok(Found {
            total: count(client, kind, request, kind.filter_for(request).as_deref()).await?,
            ..found
        }),
        Err(e) => {
            warn!(error = %e, kind = kind.name, "Hybrid search rejected; searching by keyword");
            run(client, kind, request, limit, None).await
        }
    }
}

/// A vector matches every row to some degree, so a hybrid query's own total is the size of
/// the index.
async fn count(
    client: &Client,
    kind: &'static Kind,
    request: &UnifiedSearchRequest<'_>,
    filter: Option<&str>,
) -> Result<usize, SearchError> {
    let index = client.index(kind.index);
    let mut search = client.multi_search();
    search.with_search_query(main_query(&index, request.query, filter, None));
    let federation = FederationOptions {
        limit: Some(0),
        ..Default::default()
    };
    let result: FederatedMultiSearchResponse<Value> =
        search.with_federation(federation).execute().await?;
    Ok(result.estimated_total_hits)
}

async fn run(
    client: &Client,
    kind: &'static Kind,
    request: &UnifiedSearchRequest<'_>,
    limit: usize,
    semantic: Option<&SemanticQuery>,
) -> Result<Found, SearchError> {
    let index = client.index(kind.index);
    let filter = kind.filter_for(request);
    let mut search = client.multi_search();
    search.with_search_query_and_weight(
        main_query(&index, request.query, filter.as_deref(), semantic),
        kind.weight,
    );
    if let Some(semantic) = semantic
        && request.posters
    {
        search.with_search_query_and_weight(
            poster_query(&index, request.query, filter.as_deref(), semantic),
            semantic::POSTER_WEIGHT * kind.weight,
        );
    }
    let federation = FederationOptions {
        offset: Some(request.offset),
        limit: Some(limit + 1),
        ..Default::default()
    };
    let result: FederatedMultiSearchResponse<Value> =
        search.with_federation(federation).execute().await?;

    let total = result.estimated_total_hits;
    // Best first: past a weak artwork match there is nothing but weaker ones.
    let more = result.hits.len() > limit
        && !is_weak_semantic_hit(result.hits[limit].ranking_score_details.as_ref());
    let mut seen: HashSet<String> = HashSet::new();
    let hits = result
        .hits
        .into_iter()
        .take(limit)
        .filter(|hit| !is_weak_semantic_hit(hit.ranking_score_details.as_ref()))
        .filter(|hit| match hit.result.get("id").and_then(Value::as_str) {
            // Best first, so the first copy of a title is the one to keep.
            Some(id) => seen.insert(id.to_string()),
            None => true,
        })
        .filter_map(|hit| {
            Some(Scored {
                score: hit.federation.as_ref()?.weighted_ranking_score,
                hit: parse_hit(kind.index, hit.result)?,
            })
        })
        .collect();
    Ok(Found {
        kind: kind.name,
        hits,
        more,
        total,
        parts: Vec::new(),
    })
}

fn parse_hit(index: &str, doc: Value) -> Option<SearchHit> {
    fn read<T: serde::de::DeserializeOwned>(doc: Value) -> Option<T> {
        serde_json::from_value(doc).ok()
    }
    match index {
        indexes::BOOKS => read(doc).map(SearchHit::Book),
        indexes::AUTHORS => read(doc).map(SearchHit::Author),
        indexes::SERIES => read(doc).map(SearchHit::Series),
        indexes::GENRES => read(doc).map(SearchHit::Genre),
        indexes::PAGES => read(doc).map(SearchHit::Page),
        indexes::COMMANDS => read(doc).map(SearchHit::Command),
        indexes::MOVIES => read(doc).map(SearchHit::Movie),
        indexes::TV_SHOWS => read(doc).map(SearchHit::TvShow),
        indexes::TV_SEASONS => read(doc).map(SearchHit::TvSeason),
        indexes::TV_EPISODES => read(doc).map(SearchHit::TvEpisode),
        indexes::PEOPLE => read(doc).map(SearchHit::Person),
        indexes::IPTV_CHANNELS => read(doc).map(SearchHit::IptvChannel),
        indexes::LIVETV_CHANNELS => read(doc).map(SearchHit::LivetvChannel),
        _ => None,
    }
}

pub async fn search(
    client: &Client,
    request: &UnifiedSearchRequest<'_>,
) -> Result<UnifiedSearchResponse, SearchError> {
    let narrowed = !request.kinds.is_empty();
    let each = if narrowed {
        request.limit
    } else {
        request.limit * FILL
    };
    let found = try_join_all(
        KINDS
            .iter()
            .filter(|kind| !narrowed || request.kinds.iter().any(|k| k == kind.name))
            .filter(|kind| {
                request.titles.is_none()
                    || matches!(kind.index, indexes::MOVIES | indexes::TV_SHOWS)
            })
            .filter(|kind| sections::sees_index(request.sections, kind.index))
            .map(|kind| find(client, kind, request, each)),
    )
    .await?;
    let room = if narrowed {
        usize::MAX
    } else {
        request.limit * QUOTAS
    };
    Ok(merge(found, request.limit, room))
}

/// Every kind keeps its best `quota` hits; the rest of `room` goes to whatever else is most
/// relevant.
fn merge(found: Vec<Found>, quota: usize, room: usize) -> UnifiedSearchResponse {
    let guaranteed: usize = found.iter().map(|f| f.hits.len().min(quota)).sum();
    let mut spare = room.saturating_sub(guaranteed);
    let mut has_more: Vec<&'static str> = Vec::new();
    let mut totals = BTreeMap::new();
    let mut ranked: Vec<(&'static str, Scored)> = Vec::new();
    for f in found {
        for (name, total) in [(f.kind, f.total)].into_iter().chain(f.parts) {
            if total > 0 {
                totals.insert(name.to_string(), total);
            }
        }
        if f.more {
            has_more.push(f.kind);
        }
        ranked.extend(f.hits.into_iter().map(|h| (f.kind, h)));
    }
    ranked.sort_by(|a, b| b.1.score.total_cmp(&a.1.score));

    let mut kept: HashMap<&'static str, usize> = HashMap::new();
    let mut scores = HashMap::new();
    let mut top_hits = Vec::new();
    let mut remaining = Vec::new();
    for (kind, scored) in ranked {
        let count = kept.entry(kind).or_default();
        if *count >= quota {
            if spare == 0 {
                if !has_more.contains(&kind) {
                    has_more.push(kind);
                }
                continue;
            }
            spare -= 1;
        }
        *count += 1;
        if let Some(id) = scored.hit.id() {
            scores.insert(id.to_string(), scored.score);
        }
        if *count == 1 {
            top_hits.push(scored.hit);
        } else {
            remaining.push(scored.hit);
        }
    }
    UnifiedSearchResponse {
        top_hits,
        remaining,
        has_more: has_more.into_iter().map(str::to_string).collect(),
        totals,
        scores,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::search::GenreDocument;

    fn found(kind: &'static str, scores: &[f32]) -> Found {
        Found {
            kind,
            more: false,
            total: scores.len(),
            parts: Vec::new(),
            hits: scores
                .iter()
                .enumerate()
                .map(|(i, &score)| Scored {
                    score,
                    hit: SearchHit::Genre(GenreDocument {
                        id: format!("{kind}{i}"),
                        name: kind.to_string(),
                        book_count: 0,
                    }),
                })
                .collect(),
        }
    }

    fn ids(hits: &[SearchHit]) -> Vec<&str> {
        hits.iter()
            .map(|h| match h {
                SearchHit::Genre(g) => g.id.as_str(),
                _ => unreachable!(),
            })
            .collect()
    }

    #[test]
    fn a_crowded_kind_cannot_push_out_another() {
        let merged = merge(
            vec![found("book", &[1.0; 6]), found("movie", &[0.9, 0.2, 0.1])],
            2,
            5,
        );
        assert_eq!(ids(&merged.top_hits), ["book0", "movie0"]);
        assert_eq!(ids(&merged.remaining), ["book1", "book2", "movie1"]);
        assert_eq!(merged.has_more, ["book", "movie"]);
        assert_eq!(merged.totals["book"], 6);
        assert_eq!(merged.totals["movie"], 3);
    }
}

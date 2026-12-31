//! The "For You" shelf: TMDB titles related to what a user has watched, minus what they
//! have already seen. Plain ranking, no model. A title counts for as much as the user put into
//! it, so one evening's exception says little. TMDB's related lists are fetched per seed title
//! by the discover sync and cached, so a page load only reads the cache.

use std::cmp::Ordering;
use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::discover_items::{
    DiscoverItem, DiscoverItemWithStatus, attach_status, movie_to_discover_item, title_key,
    tv_to_discover_item, wanted_among,
};
use kobbler_core::sections::SectionSet;
use kobbler_db::repositories;
use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::video_metadata::tmdb::{TmdbProvider, TmdbRelation};

pub const RELATED_PROVIDER: &str = "tmdb_related";

/// Related lists change slowly; a week keeps TMDB traffic to new seeds.
const RELATED_TTL_SECS: i64 = 7 * 24 * 3600;
const SEED_COUNT: usize = 20;
const SHELF_LEN: usize = 20;
/// Fewer picks than this reads as noise rather than taste, so the shelf is hidden.
const MIN_SHELF: usize = 6;
const SIMILAR_WEIGHT: f64 = 0.4;
/// Taste outlasts a season: a title loses half its say in this many days, but never all of it.
const HALF_LIFE_DAYS: f64 = 180.0;
const OLDEST_WEIGHT: f64 = 0.25;
const DISLIKED: f64 = 2.0;
const LIKED: f64 = 4.0;
const LIKED_WEIGHT: f64 = 1.5;
/// What each further pick led by the same title is worth beside the one before it.
const REPEAT_WEIGHT: f64 = 0.75;

#[derive(Debug, Clone)]
pub struct HistoryEntry {
    pub media_type: String,
    pub tmdb_id: String,
    pub title: String,
    pub at: Option<OffsetDateTime>,
    /// How much of it was watched, from 0 to 1.
    pub depth: f64,
    /// The user's own stars, 1 to 5.
    pub rating: Option<f64>,
}

impl HistoryEntry {
    /// How much it says about the user's taste; `None` for what they did not like.
    fn weight(&self, now: OffsetDateTime) -> Option<f64> {
        let liking = match self.rating {
            Some(stars) if stars <= DISLIKED => return None,
            Some(stars) if stars >= LIKED => LIKED_WEIGHT,
            _ => 1.0,
        };
        let recency = self.at.map_or(OLDEST_WEIGHT, |at| {
            let days = (now - at).as_seconds_f64().max(0.0) / 86_400.0;
            0.5_f64.powf(days / HALF_LIFE_DAYS).max(OLDEST_WEIGHT)
        });
        Some(self.depth * recency * liking)
    }
}

/// The titles that say most about the user, heaviest first.
fn seeds(history: Vec<HistoryEntry>, now: OffsetDateTime) -> Vec<(HistoryEntry, f64)> {
    let mut seeds: Vec<(HistoryEntry, f64)> = history
        .into_iter()
        .filter_map(|entry| {
            let weight = entry.weight(now)?;
            Some((entry, weight))
        })
        .collect();
    seeds.sort_by(|a, b| b.1.total_cmp(&a.1));
    seeds.truncate(SEED_COUNT);
    seeds
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RelatedTitles {
    pub recommendations: Vec<DiscoverItem>,
    pub similar: Vec<DiscoverItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Seed {
    pub media_type: String,
    pub tmdb_id: Option<i64>,
    pub title: String,
}

#[derive(Debug, Clone)]
pub struct Pick {
    pub item: DiscoverItem,
    pub because: Vec<Seed>,
}

#[derive(Debug, Serialize)]
pub struct ForYouItem {
    #[serde(flatten)]
    pub item: DiscoverItemWithStatus,
    pub because: Vec<String>,
    pub because_items: Vec<Seed>,
}

fn related_key(media_type: &str, tmdb_id: &str) -> String {
    format!("{media_type}:{tmdb_id}")
}

/// Every title the user has started, most recent first: library watch state plus the
/// history of their Stremio account, or of the household's if they claimed it. Titles the
/// user excluded are left out, and a watch imported without a date sorts last rather than
/// as new.
pub async fn history(pool: &PgPool, user_id: Uuid) -> sqlx::Result<Vec<HistoryEntry>> {
    let rows = sqlx::query!(
        r#"
        WITH acct AS (
            SELECT a.id FROM stremio_accounts a
            JOIN users u ON u.id = $1
            WHERE a.user_id = $1 OR (a.user_id IS NULL AND u.stremio_household_is_mine)
            ORDER BY a.user_id NULLS LAST
            LIMIT 1
        ),
        started AS (
            SELECT 'movie' AS media_type, m.identifiers->>'tmdb_id' AS tmdb_id, m.title,
                   CASE WHEN ws.source = 'local' THEN COALESCE(ws.watched_at, ws.updated_at)
                        ELSE ws.watched_at END AS at,
                   CASE WHEN ws.watched THEN 0.7 ELSE 0.2 END::float8 AS depth,
                   ws.rating
            FROM movie_watch_states ws
            JOIN movies m ON m.id = ws.movie_id
            WHERE ws.user_id = $1 AND (ws.watched OR ws.position_seconds > 0)
            UNION ALL
            SELECT 'tv', s.identifiers->>'tmdb_id', s.title, w.at,
                   LEAST(w.episodes / 6.0, 1)::float8, r.rating
            FROM (
                SELECT se.show_id,
                       MAX(CASE WHEN ws.source = 'local'
                                THEN COALESCE(ws.watched_at, ws.updated_at)
                                ELSE ws.watched_at END) AS at,
                       COUNT(*) AS episodes
                FROM tv_watch_states ws
                JOIN tv_episodes e ON e.id = ws.episode_id
                JOIN tv_seasons se ON se.id = e.season_id
                WHERE ws.user_id = $1 AND (ws.watched OR ws.position_seconds > 0)
                GROUP BY se.show_id
            ) w
            JOIN tv_shows s ON s.id = w.show_id
            LEFT JOIN tv_show_ratings r ON r.show_id = s.id AND r.user_id = $1
            UNION ALL
            SELECT h.media_type, h.tmdb_id, COALESCE(h.title, h.name), h.last_watched,
                   CASE WHEN h.media_type = 'movie' AND h.watched THEN 0.7
                        WHEN h.media_type = 'movie' THEN 0.2
                        WHEN h.season > 1 THEN 1
                        ELSE LEAST(GREATEST(COALESCE(h.episode, 1), 1) / 6.0, 1)
                   END::float8,
                   NULL::float8
            FROM stremio_history_items h
            JOIN acct ON acct.id = h.account_id
        )
        SELECT media_type AS "media_type!",
               tmdb_id AS "tmdb_id!",
               (array_agg(title ORDER BY at DESC NULLS LAST))[1] AS "title!",
               MAX(at) AS at,
               MAX(depth) AS "depth!",
               MAX(rating) AS rating
        FROM started
        WHERE tmdb_id IS NOT NULL AND tmdb_id <> ''
          AND NOT EXISTS (
              SELECT 1 FROM watch_history_exclusions x
              WHERE x.user_id = $1 AND x.media_type = started.media_type
                AND x.tmdb_id = started.tmdb_id
          )
        GROUP BY media_type, tmdb_id
        ORDER BY MAX(at) DESC NULLS LAST, media_type, tmdb_id
        "#,
        user_id,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| HistoryEntry {
            media_type: r.media_type,
            tmdb_id: r.tmdb_id,
            title: r.title,
            at: r.at,
            depth: r.depth,
            rating: r.rating,
        })
        .collect())
}

/// Fetches related lists for every user's seeds that the cache does not already hold.
pub async fn refresh_related(pool: &PgPool, tmdb: &TmdbProvider) -> (usize, Vec<String>) {
    let mut errors = Vec::new();
    let users = match sqlx::query_scalar!("SELECT id FROM users")
        .fetch_all(pool)
        .await
    {
        Ok(users) => users,
        Err(e) => return (0, vec![format!("Failed to list users for For You: {e}")]),
    };

    let now = OffsetDateTime::now_utc();
    let mut wanted: Vec<HistoryEntry> = Vec::new();
    let mut queued = HashSet::new();
    for user_id in users {
        match history(pool, user_id).await {
            Ok(entries) => {
                for (entry, _) in seeds(entries, now) {
                    if queued.insert(related_key(&entry.media_type, &entry.tmdb_id)) {
                        wanted.push(entry);
                    }
                }
            }
            Err(e) => errors.push(format!("Failed to read watch history for {user_id}: {e}")),
        }
    }

    let expires = now + time::Duration::seconds(RELATED_TTL_SECS);
    let mut fetched = 0;
    for seed in wanted {
        let key = related_key(&seed.media_type, &seed.tmdb_id);
        if matches!(
            metadata_cache::get(pool, RELATED_PROVIDER, &key).await,
            Ok(Some(_))
        ) {
            continue;
        }
        let related = match fetch_related(tmdb, &seed).await {
            Ok(related) => related,
            Err(e) => {
                errors.push(format!("TMDB related titles for {}: {e}", seed.title));
                continue;
            }
        };
        match metadata_cache::set(pool, RELATED_PROVIDER, &key, &json!(related), expires).await {
            Ok(()) => fetched += 1,
            Err(e) => errors.push(format!("Failed to cache related titles for {key}: {e}")),
        }
    }
    (fetched, errors)
}

async fn fetch_related(
    tmdb: &TmdbProvider,
    seed: &HistoryEntry,
) -> Result<RelatedTitles, kobbler_metadata::video_metadata::VideoProviderError> {
    let id = seed.tmdb_id.as_str();
    Ok(match seed.media_type.as_str() {
        "movie" => RelatedTitles {
            recommendations: tmdb
                .related_movies(id, TmdbRelation::Recommendations)
                .await?
                .into_iter()
                .map(movie_to_discover_item)
                .collect(),
            similar: tmdb
                .related_movies(id, TmdbRelation::Similar)
                .await?
                .into_iter()
                .map(movie_to_discover_item)
                .collect(),
        },
        _ => RelatedTitles {
            recommendations: tmdb
                .related_tv(id, TmdbRelation::Recommendations)
                .await?
                .into_iter()
                .map(tv_to_discover_item)
                .collect(),
            similar: tmdb
                .related_tv(id, TmdbRelation::Similar)
                .await?
                .into_iter()
                .map(tv_to_discover_item)
                .collect(),
        },
    })
}

/// A title and its related ones, with how much it says about the user.
pub struct SeedTitles {
    pub entry: HistoryEntry,
    pub weight: f64,
    pub related: RelatedTitles,
}

struct Candidate {
    item: DiscoverItem,
    score: f64,
    by_seed: Vec<(usize, f64)>,
}

/// How much of the user's watching each genre is behind, from 0 to 1, told by what TMDB relates
/// to it: the seeds' own genres are not always known.
fn genre_shares(seeds: &[SeedTitles]) -> HashMap<&str, f64> {
    let mut shares: HashMap<&str, f64> = HashMap::new();
    for seed in seeds {
        let list = &seed.related.recommendations;
        for genre in list.iter().flat_map(|item| &item.genres) {
            *shares.entry(genre).or_default() += seed.weight / list.len() as f64;
        }
    }
    let most = shares.values().copied().fold(0.0, f64::max);
    if most > 0.0 {
        shares.values_mut().for_each(|share| *share /= most);
    }
    shares
}

fn genre_fit(item: &DiscoverItem, shares: &HashMap<&str, f64>) -> f64 {
    if item.genres.is_empty() {
        return 1.0;
    }
    let known: f64 = item
        .genres
        .iter()
        .filter_map(|g| shares.get(g.as_str()))
        .sum();
    0.5 + known / item.genres.len() as f64
}

/// A seed's top recommendations outweigh its tail, a title several seeds point at climbs above
/// any one seed's favourite, and genres the user keeps coming back to climb above the rest. No
/// seed gets to fill the shelf while others have something to offer.
pub fn rank(seeds: &[SeedTitles], seen: &HashSet<(String, String)>) -> Vec<Pick> {
    let mut candidates: HashMap<(String, String), Candidate> = HashMap::new();
    for (i, seed) in seeds.iter().enumerate() {
        for (list, list_weight) in [
            (&seed.related.recommendations, 1.0),
            (&seed.related.similar, SIMILAR_WEIGHT),
        ] {
            let len = list.len().max(1) as f64;
            for (pos, item) in list.iter().enumerate() {
                let key = (item.media_type.clone(), item.provider_id.clone());
                if seen.contains(&key) || item.poster_url.is_none() {
                    continue;
                }
                let weight = seed.weight * list_weight * (1.0 - 0.5 * pos as f64 / len);
                let candidate = candidates.entry(key).or_insert_with(|| Candidate {
                    item: item.clone(),
                    score: 0.0,
                    by_seed: Vec::new(),
                });
                candidate.score += weight;
                match candidate.by_seed.iter_mut().find(|(s, _)| *s == i) {
                    Some((_, w)) => *w += weight,
                    None => candidate.by_seed.push((i, weight)),
                }
            }
        }
    }

    let shares = genre_shares(seeds);
    let mut by_lead: BTreeMap<usize, Vec<Candidate>> = BTreeMap::new();
    for mut c in candidates.into_values() {
        c.score *= genre_fit(&c.item, &shares);
        c.by_seed.sort_by(|a, b| b.1.total_cmp(&a.1));
        by_lead.entry(c.by_seed[0].0).or_default().push(c);
    }
    let mut ranked: Vec<Candidate> = Vec::new();
    for mut led in by_lead.into_values() {
        led.sort_by(best_first);
        for (nth, mut c) in led.into_iter().enumerate() {
            c.score *= REPEAT_WEIGHT.powi(nth as i32);
            ranked.push(c);
        }
    }
    ranked.sort_by(best_first);
    ranked
        .into_iter()
        .map(|c| Pick {
            item: c.item,
            because: c
                .by_seed
                .into_iter()
                .map(|(i, _)| {
                    let seed = &seeds[i].entry;
                    Seed {
                        media_type: seed.media_type.clone(),
                        tmdb_id: seed.tmdb_id.parse().ok(),
                        title: seed.title.clone(),
                    }
                })
                .collect(),
        })
        .collect()
}

fn best_first(a: &Candidate, b: &Candidate) -> Ordering {
    b.score
        .total_cmp(&a.score)
        .then_with(|| a.item.media_type.cmp(&b.item.media_type))
        .then_with(|| a.item.provider_id.cmp(&b.item.provider_id))
}

/// The shelf as stored, with TMDB art URLs still raw so the sync can warm them.
pub async fn picks(
    pool: &PgPool,
    user_id: Uuid,
    is_kids: bool,
    sections: SectionSet,
) -> repositories::Result<Vec<Pick>> {
    let history = history(pool, user_id).await?;
    if history.is_empty() {
        return Ok(Vec::new());
    }
    let mut seen: HashSet<(String, String)> = history
        .iter()
        .map(|h| (h.media_type.clone(), h.tmdb_id.clone()))
        .collect();
    seen.extend(repositories::for_you_dismissals::list(pool, user_id).await?);
    let seeds = seeds(history, OffsetDateTime::now_utc());
    let keys: Vec<String> = seeds
        .iter()
        .map(|(s, _)| related_key(&s.media_type, &s.tmdb_id))
        .collect();
    let mut cached: HashMap<String, RelatedTitles> =
        metadata_cache::get_many(pool, RELATED_PROVIDER, &keys)
            .await?
            .into_iter()
            .filter_map(|(key, value)| Some((key, serde_json::from_value(value).ok()?)))
            .collect();
    let seeds: Vec<SeedTitles> = seeds
        .into_iter()
        .zip(keys)
        .filter_map(|((entry, weight), key)| {
            Some(SeedTitles {
                entry,
                weight,
                related: cached.remove(&key)?,
            })
        })
        .collect();

    let mut shelf = rank(&seeds, &seen);
    shelf.retain(|p| sections.has_title(&p.item.media_type));
    if !is_kids {
        let wanted = wanted_among(pool, shelf.iter().map(|p| &p.item)).await;
        shelf.retain(|p| !wanted.contains(&title_key(&p.item)));
    }
    if is_kids {
        let titles: Vec<(String, String)> = shelf
            .iter()
            .map(|p| (p.item.media_type.clone(), p.item.provider_id.clone()))
            .collect();
        let allowed = kobbler_db::kids::discover_titles_allowed(pool, &titles).await?;
        shelf
            .retain(|p| allowed.contains(&(p.item.media_type.clone(), p.item.provider_id.clone())));
    }
    shelf.truncate(SHELF_LEN);
    if shelf.len() < MIN_SHELF {
        shelf.clear();
    }
    Ok(shelf)
}

pub async fn for_you(
    pool: &PgPool,
    user_id: Uuid,
    is_kids: bool,
    sections: SectionSet,
) -> Vec<ForYouItem> {
    let picks = match picks(pool, user_id, is_kids, sections).await {
        Ok(picks) => picks,
        Err(e) => {
            tracing::warn!("Failed to build For You: {e}");
            return Vec::new();
        }
    };
    let (items, because): (Vec<DiscoverItem>, Vec<Vec<Seed>>) =
        picks.into_iter().map(|p| (p.item, p.because)).unzip();
    attach_status(pool, items)
        .await
        .into_iter()
        .zip(because)
        .map(|(item, because_items)| ForYouItem {
            item,
            because: because_items.iter().map(|s| s.title.clone()).collect(),
            because_items,
        })
        .collect()
}

/// Every user's shelf art, for the sync to keep on disk.
pub async fn art_sources(pool: &PgPool) -> Vec<String> {
    let users = match sqlx::query!("SELECT id, is_kids FROM users")
        .fetch_all(pool)
        .await
    {
        Ok(users) => users,
        Err(e) => {
            tracing::warn!("Failed to list users for For You art: {e}");
            return Vec::new();
        }
    };
    let mut srcs = Vec::new();
    for user in users {
        if let Ok(picks) = picks(pool, user.id, user.is_kids, SectionSet::ALL).await {
            srcs.extend(
                picks
                    .into_iter()
                    .flat_map(|p| [p.item.backdrop_url, p.item.poster_url])
                    .flatten(),
            );
        }
    }
    srcs
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(media_type: &str, id: &str) -> DiscoverItem {
        DiscoverItem {
            provider: "tmdb".into(),
            provider_id: id.into(),
            media_type: media_type.into(),
            title: format!("Title {id}"),
            year: None,
            release_date: None,
            description: None,
            poster_url: Some(format!("https://image.tmdb.org/t/p/w500/{id}.jpg")),
            backdrop_url: None,
            genres: vec![],
            rating: None,
            rating_count: None,
            authors: vec![],
            identifiers: json!({ "tmdb_id": id }),
        }
    }

    fn entry(title: &str) -> HistoryEntry {
        HistoryEntry {
            media_type: "tv".into(),
            tmdb_id: title.into(),
            title: title.into(),
            at: None,
            depth: 1.0,
            rating: None,
        }
    }

    fn seed(title: &str, weight: f64, recs: &[&str], similar: &[&str]) -> SeedTitles {
        SeedTitles {
            entry: entry(title),
            weight,
            related: RelatedTitles {
                recommendations: recs.iter().map(|id| item("tv", id)).collect(),
                similar: similar.iter().map(|id| item("tv", id)).collect(),
            },
        }
    }

    fn of_genre(mut seed: SeedTitles, genre: &str) -> SeedTitles {
        for item in &mut seed.related.recommendations {
            item.genres = vec![genre.into()];
        }
        seed
    }

    fn ids(picks: &[Pick]) -> Vec<&str> {
        picks.iter().map(|p| p.item.provider_id.as_str()).collect()
    }

    #[test]
    fn titles_several_seeds_agree_on_lead_the_shelf() {
        let seeds = [
            seed("A", 1.0, &["1", "2", "3"], &[]),
            seed("B", 1.0, &["3", "4"], &[]),
        ];
        let picks = rank(&seeds, &HashSet::new());
        assert_eq!(ids(&picks)[0], "3");
        assert_eq!(picks[0].because.len(), 2);
    }

    #[test]
    fn seen_titles_and_posterless_ones_are_dropped() {
        let mut seeds = [seed("A", 1.0, &["1", "2", "3"], &[])];
        seeds[0].related.recommendations[2].poster_url = None;
        let seen = HashSet::from([("tv".to_string(), "1".to_string())]);
        assert_eq!(ids(&rank(&seeds, &seen)), vec!["2"]);
    }

    #[test]
    fn recommendations_outrank_similar_and_heavy_seeds_outrank_light() {
        let seeds = [
            seed("Heavy", 1.0, &["h"], &["s"]),
            seed("Light", 0.6, &["l"], &[]),
        ];
        assert_eq!(ids(&rank(&seeds, &HashSet::new())), vec!["h", "l", "s"]);
    }

    #[test]
    fn because_names_the_strongest_seed_first() {
        let seeds = [
            seed("Weak", 1.0, &[], &["x"]),
            seed("Strong", 1.0, &["x"], &[]),
        ];
        let picks = rank(&seeds, &HashSet::new());
        let titles: Vec<&str> = picks[0].because.iter().map(|s| s.title.as_str()).collect();
        assert_eq!(titles, vec!["Strong", "Weak"]);
    }

    #[test]
    fn no_seed_fills_the_shelf_while_others_have_something() {
        let seeds = [
            seed("A", 1.0, &["a1", "a2", "a3", "a4", "a5", "a6"], &[]),
            seed("B", 0.5, &["b1", "b2"], &[]),
        ];
        let picks = rank(&seeds, &HashSet::new());
        let first = &ids(&picks)[..4];
        assert!(first.contains(&"b1"), "{first:?}");
        assert_eq!(picks.len(), 8);
    }

    #[test]
    fn genres_the_user_keeps_coming_back_to_rank_higher() {
        let seeds = [
            of_genre(seed("Drama 1", 0.5, &["d1"], &[]), "Drama"),
            of_genre(seed("Drama 2", 0.5, &["d2"], &[]), "Drama"),
            of_genre(seed("Boxing", 0.55, &["b"], &[]), "Sport"),
        ];
        assert_eq!(ids(&rank(&seeds, &HashSet::new())), vec!["d1", "d2", "b"]);
    }

    #[test]
    fn what_a_title_says_depends_on_how_much_when_and_how_well_liked() {
        let now = OffsetDateTime::now_utc();
        let watched = |title: &str, days: i64, depth, rating| HistoryEntry {
            at: Some(now - time::Duration::days(days)),
            depth,
            rating,
            ..entry(title)
        };
        let order: Vec<String> = seeds(
            vec![
                watched("one-off", 0, 1.0 / 6.0, None),
                watched("disliked", 0, 1.0, Some(2.0)),
                watched("followed", 120, 1.0, None),
                watched("loved", 120, 1.0, Some(5.0)),
                watched("long ago", 3000, 1.0, None),
            ],
            now,
        )
        .into_iter()
        .map(|(e, _)| e.title)
        .collect();
        assert_eq!(order, ["loved", "followed", "long ago", "one-off"]);
    }
}

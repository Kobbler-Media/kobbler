//! One ranked list of what the library holds and what TMDB and Hardcover are known to, answered
//! without asking either of them.

use std::collections::{HashMap, HashSet};

use kobbler_db::library_status::{batch_book_status, batch_movie_status, batch_tv_status};
use kobbler_db::repositories::title_catalogue::{self, CatalogueTitle};
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use serde::Serialize;
use serde_json::json;
use sqlx::PgPool;

use crate::discover_items::{DiscoverItem, DiscoverItemWithStatus, with_status};
use crate::search::{KnownTitle, SearchBackend, SearchHit, UnifiedSearchResponse};

#[derive(Debug, Serialize)]
#[serde(tag = "from", rename_all = "snake_case")]
pub enum WallEntry {
    Library { hit: Box<SearchHit> },
    Catalogue { item: Box<DiscoverItemWithStatus> },
}

/// A film or show that is ours over one that isn't and answers the query as well.
const OWNED: f32 = 0.05;
/// A title that is the whole query, over a better known one that goes on after it.
const NAMED: f32 = 0.1;
/// A book that isn't ours, next to a film or show of the same name.
const OTHER_BOOK: f32 = 0.95;

/// A title from elsewhere, and how well it answers the query.
pub struct Known {
    item: DiscoverItemWithStatus,
    score: f32,
}

pub async fn catalogue(
    pool: &PgPool,
    search: &dyn SearchBackend,
    query: &str,
    media_types: &[String],
    limit: usize,
) -> kobbler_db::repositories::Result<Vec<Known>> {
    let found = match search.known_titles(query, media_types, limit).await {
        Ok(found) => found,
        Err(e) => {
            tracing::debug!(error = %e, "Known titles come from the database");
            let titles = title_catalogue::find(pool, query, media_types, limit as i64).await?;
            let unscored = |title| KnownTitle { title, score: 0.0 };
            titles.into_iter().map(unscored).collect()
        }
    };
    let ids = |media: &str| -> Vec<String> {
        found
            .iter()
            .filter(|t| t.title.media_type == media)
            .map(|t| t.title.provider_id.to_string())
            .collect()
    };
    let (movie_ids, show_ids, book_ids) = (ids("movie"), ids("tv"), ids("book"));
    let (movies, shows, books) = tokio::join!(
        batch_movie_status(pool, &movie_ids),
        batch_tv_status(pool, &show_ids),
        batch_book_status(pool, "hardcover", &book_ids),
    );
    Ok(found
        .into_iter()
        .map(|KnownTitle { title, score }| {
            let book = (title.media_type == "book")
                .then(|| books.get(&title.provider_id.to_string()))
                .flatten();
            let mut item = with_status(to_item(title), &movies, &shows);
            if let Some(book) = book {
                item.library_id = Some(book.id);
                item.want_status = book.want_status.clone();
                item.is_in_library = book.is_in_library;
            }
            Known { item, score }
        })
        .collect())
}

fn to_item(title: CatalogueTitle) -> DiscoverItem {
    let id = title.provider_id.to_string();
    let book = title.media_type == "book";
    DiscoverItem {
        provider: if book { "hardcover" } else { "tmdb" }.into(),
        poster_url: if book {
            title.art
        } else {
            TmdbProvider::poster_url(title.art.as_deref())
        },
        identifiers: if book {
            json!({ "hardcover": id })
        } else {
            json!({ "tmdb_id": id })
        },
        provider_id: id,
        media_type: title.media_type,
        title: title.title,
        year: title.year,
        release_date: None,
        description: None,
        backdrop_url: None,
        genres: vec![],
        rating: None,
        rating_count: None,
        authors: title.author.into_iter().collect(),
    }
}

/// Everything by how well it answers the query, which Meilisearch scores the same way for the
/// library and for the known titles. Seasons and episodes follow every title, for a client to
/// show apart.
pub fn arrange(query: &str, found: UnifiedSearchResponse, known: Vec<Known>) -> Vec<WallEntry> {
    let UnifiedSearchResponse {
        top_hits,
        remaining,
        scores,
        ..
    } = found;
    let hits: Vec<SearchHit> = top_hits.into_iter().chain(remaining).collect();
    let score_of = |hit: &SearchHit| {
        let score = hit.id().and_then(|id| scores.get(id));
        score.copied().unwrap_or_default()
    };
    let held: HashSet<String> = hits
        .iter()
        .filter_map(|hit| hit.id())
        .map(str::to_string)
        .collect();
    let owned_books: HashSet<(String, String)> = hits
        .iter()
        .filter_map(|hit| match hit {
            SearchHit::Book(b) => Some(b),
            _ => None,
        })
        .flat_map(|b| b.authors.iter().map(|a| (plain(&b.title), plain(a))))
        .collect();

    let (mut parts, hits): (Vec<_>, Vec<_>) = hits
        .into_iter()
        .partition(|hit| matches!(hit, SearchHit::TvSeason(_) | SearchHit::TvEpisode(_)));
    keep_parts_asked_for(query, &hits, &mut parts);
    parts.sort_by(|a, b| score_of(b).total_cmp(&score_of(a)));

    let query = plain(query);
    let named = |name: &str| if is_named(name, &query) { NAMED } else { 0.0 };
    let mut ranked: Vec<(f32, WallEntry)> = hits
        .into_iter()
        .map(|hit| {
            let score = score_of(&hit) + OWNED + named(hit_name(&hit));
            (score, WallEntry::Library { hit: Box::new(hit) })
        })
        .collect();
    for Known { item, score } in known {
        let title = &item.item;
        let listed = item
            .library_id
            .is_some_and(|id| held.contains(&id.to_string()))
            || title
                .authors
                .iter()
                .any(|a| owned_books.contains(&(plain(&title.title), plain(a))));
        if listed {
            continue;
        }
        let weight = if title.media_type == "book" {
            OTHER_BOOK
        } else {
            1.0
        };
        ranked.push((
            score * weight + named(&title.title),
            WallEntry::Catalogue {
                item: Box::new(item),
            },
        ));
    }
    ranked.sort_by(|(a, _), (b, _)| b.total_cmp(a));
    ranked
        .into_iter()
        .map(|(_, entry)| entry)
        .chain(
            parts
                .into_iter()
                .map(|hit| WallEntry::Library { hit: Box::new(hit) }),
        )
        .collect()
}

/// Every season and episode answers to its show's name. Where the show is listed, only those
/// stay that the rest of the query is about: "severance s01e02", "severance half loop".
fn keep_parts_asked_for(query: &str, titles: &[SearchHit], parts: &mut Vec<SearchHit>) {
    let query = plain(query);
    let shows: HashMap<&str, String> = titles
        .iter()
        .filter_map(|hit| match hit {
            SearchHit::TvShow(show) => Some((show.id.as_str(), plain(&show.title))),
            _ => None,
        })
        .collect();
    let about = |part: &SearchHit| -> Option<(String, usize)> {
        let (show_id, own) = match part {
            SearchHit::TvSeason(s) => (
                &s.show_id,
                format!(
                    "season {} {} {}",
                    s.season_identifier,
                    s.season_code,
                    s.season_title.as_deref().unwrap_or_default()
                ),
            ),
            SearchHit::TvEpisode(e) => (
                &e.show_id,
                format!(
                    "{} {}",
                    e.episode_code,
                    e.episode_title.as_deref().unwrap_or_default()
                ),
            ),
            _ => return None,
        };
        let show = shows.get(show_id.as_str())?;
        let own = plain(&own);
        let starts_one = |text: &str, word: &str| text.split(' ').any(|w| w.starts_with(word));
        let matched = query
            .split(' ')
            .filter(|word| !starts_one(show, word) && starts_one(&own, word))
            .count();
        Some((show_id.clone(), matched))
    };
    let mut best: HashMap<String, usize> = HashMap::new();
    for (show, matched) in parts.iter().filter_map(about) {
        let most = best.entry(show).or_insert(1);
        *most = matched.max(*most);
    }
    parts.retain(|part| about(part).is_none_or(|(show, matched)| matched >= best[&show]));
}

fn plain(text: &str) -> String {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn without_article(text: &str) -> &str {
    ["the ", "a ", "an "]
        .iter()
        .find_map(|article| text.strip_prefix(article))
        .unwrap_or(text)
}

fn is_named(name: &str, query: &str) -> bool {
    let name = plain(name);
    name == query || without_article(&name) == query
}

fn hit_name(hit: &SearchHit) -> &str {
    match hit {
        SearchHit::Book(b) => &b.title,
        SearchHit::Author(a) => &a.name,
        SearchHit::Series(s) => &s.name,
        SearchHit::Movie(m) => &m.title,
        SearchHit::TvShow(s) => &s.title,
        SearchHit::Person(p) => &p.name,
        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::search::{SeriesDocument, TvEpisodeDocument, TvSeasonDocument};

    fn series(name: &str) -> SearchHit {
        SearchHit::Series(SeriesDocument {
            id: name.into(),
            name: name.into(),
            book_count: 1,
            wanting: false,
        })
    }

    fn show(title: &str) -> SearchHit {
        let doc = json!({
            "id": title, "title": title, "year": null, "genres": [], "poster_url": null,
            "status": null, "network": null, "first_letter": "S", "rating": null,
            "total_episodes": 0, "available_episode_count": 0, "kind": "tv", "wanting": false,
            "description": null, "runtime": null, "content_rating": null,
        });
        SearchHit::TvShow(serde_json::from_value(doc).unwrap())
    }

    fn season(show: &str, number: u32) -> SearchHit {
        SearchHit::TvSeason(TvSeasonDocument {
            id: format!("S{number}"),
            show_id: show.into(),
            show_title: show.into(),
            display_title: format!("{show} Season {number}"),
            season_title: None,
            season_identifier: number.to_string(),
            season_code: format!("S{number:02}"),
            poster_url: None,
            episode_count: 1,
            is_special: false,
        })
    }

    fn episode(show: &str, code: &str, title: &str) -> SearchHit {
        SearchHit::TvEpisode(TvEpisodeDocument {
            id: code.into(),
            show_id: show.into(),
            season_id: String::new(),
            show_title: show.into(),
            display_title: format!("{show} {code} {title}"),
            episode_title: Some(title.into()),
            episode_code: code.into(),
            still_url: None,
            is_in_library: true,
            want_status: "none".into(),
            air_date: None,
            air_date_ts: None,
            season_sort_order: 1,
            episode_sort_order: 1,
            runtime: None,
            description: None,
        })
    }

    fn known(media_type: &str, title: &str, score: f32) -> Known {
        Known {
            item: DiscoverItemWithStatus {
                item: to_item(CatalogueTitle {
                    media_type: media_type.into(),
                    provider_id: 1,
                    title: title.into(),
                    author: None,
                    art: None,
                    year: None,
                }),
                library_id: None,
                want_status: None,
                is_in_library: None,
            },
            score,
        }
    }

    fn names(query: &str, hits: Vec<(SearchHit, f32)>, titles: Vec<Known>) -> Vec<String> {
        let found = UnifiedSearchResponse {
            scores: hits
                .iter()
                .map(|(hit, score)| (hit.id().unwrap().to_string(), *score))
                .collect(),
            remaining: hits.into_iter().map(|(hit, _)| hit).collect(),
            ..Default::default()
        };
        arrange(query, found, titles)
            .iter()
            .map(|entry| match entry {
                WallEntry::Library { hit } => match hit.as_ref() {
                    SearchHit::TvSeason(_) | SearchHit::TvEpisode(_) => hit.id().unwrap().into(),
                    hit => format!("own {}", hit_name(hit)),
                },
                WallEntry::Catalogue { item } => {
                    format!("{} {}", item.item.media_type, item.item.title)
                }
            })
            .collect()
    }

    #[test]
    fn a_closer_match_comes_first_whoever_has_it() {
        assert_eq!(
            names(
                "office",
                vec![(series("Box Office"), 0.96), (series("Officer"), 0.5)],
                vec![
                    known("movie", "Office Space", 1.04),
                    known("tv", "The Office", 1.0),
                    known("book", "Office", 1.0),
                ],
            ),
            [
                "tv The Office",
                "book Office",
                "movie Office Space",
                "own Box Office",
                "own Officer",
            ],
        );
    }

    #[test]
    fn ours_comes_before_one_that_matches_as_well() {
        assert_eq!(
            names(
                "dune",
                vec![(series("Dune Saga"), 0.99)],
                vec![known("movie", "Dune Two", 0.99)]
            ),
            ["own Dune Saga", "movie Dune Two"],
        );
    }

    #[test]
    fn a_listed_shows_parts_are_there_when_asked_for() {
        let show_title = "Severance";
        for (query, expected) in [
            ("severance", vec![]),
            ("sevrance", vec![]),
            ("severance s01", vec!["S1", "S01E01", "S01E02"]),
            ("sevrance s01e02", vec!["S01E02"]),
            ("severance season 2", vec!["S2"]),
            ("severance half loop", vec!["S01E02"]),
        ] {
            let hits = vec![
                (show(show_title), 1.3),
                (season(show_title, 1), 0.8),
                (season(show_title, 2), 0.79),
                (episode(show_title, "S01E01", "Good News About Hell"), 0.7),
                (episode(show_title, "S01E02", "Half Loop"), 0.69),
            ];
            let mut wanted = vec!["own Severance".to_string()];
            wanted.extend(expected.into_iter().map(String::from));
            assert_eq!(names(query, hits, vec![]), wanted, "{query}");
        }
    }

    #[test]
    fn a_part_whose_show_is_not_listed_stays() {
        let hits = vec![(episode("Severance", "S01E02", "Half Loop"), 0.7)];
        assert_eq!(names("loops", hits, vec![]), ["S01E02"]);
    }
}

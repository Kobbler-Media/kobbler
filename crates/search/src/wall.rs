//! One ranked list of what the library holds and what TMDB and Hardcover are known to, answered
//! without asking either of them.

use std::collections::HashSet;

use kobbler_db::library_status::{batch_book_status, batch_movie_status, batch_tv_status};
use kobbler_db::repositories::title_catalogue::{self, CatalogueTitle};
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use serde::Serialize;
use serde_json::json;
use sqlx::PgPool;

use crate::discover_items::{DiscoverItem, DiscoverItemWithStatus, with_status};
use crate::search::SearchHit;

#[derive(Debug, Serialize)]
#[serde(tag = "from", rename_all = "snake_case")]
pub enum WallEntry {
    Library { hit: Box<SearchHit> },
    Catalogue { item: Box<DiscoverItemWithStatus> },
}

pub async fn catalogue(
    pool: &PgPool,
    query: &str,
    media_types: &[String],
    limit: i64,
) -> kobbler_db::repositories::Result<Vec<DiscoverItemWithStatus>> {
    let found = title_catalogue::find(pool, query, media_types, limit).await?;
    let ids = |media: &str| -> Vec<String> {
        found
            .iter()
            .filter(|t| t.media_type == media)
            .map(|t| t.provider_id.to_string())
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
        .map(|title| {
            let book = (title.media_type == "book")
                .then(|| books.get(&title.provider_id.to_string()))
                .flatten();
            let mut item = with_status(to_item(title), &movies, &shows);
            if let Some(book) = book {
                item.library_id = Some(book.id);
                item.want_status = book.want_status.clone();
                item.is_in_library = book.is_in_library;
            }
            item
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

/// Titles named outright come first, then those the query starts, then those with a word it
/// starts, then whatever else the library's search found. Within each, the library's films and
/// shows, other films and shows, the library's books and people, and other books take turns,
/// the earlier ones more often. Neither source has a score the other's could be held against.
/// Seasons and episodes follow every title, for a client to show apart.
pub fn arrange(
    query: &str,
    hits: Vec<SearchHit>,
    catalogue: Vec<DiscoverItemWithStatus>,
) -> Vec<WallEntry> {
    let query = plain(query);
    let held: HashSet<String> = hits.iter().filter_map(hit_id).map(str::to_string).collect();
    let owned_books: HashSet<(String, String)> = hits
        .iter()
        .filter_map(|hit| match hit {
            SearchHit::Book(b) => Some(b),
            _ => None,
        })
        .flat_map(|b| b.authors.iter().map(|a| (plain(&b.title), plain(a))))
        .collect();
    let catalogue = catalogue.into_iter().filter(|t| {
        t.library_id
            .is_none_or(|id| !held.contains(&id.to_string()))
            && !t
                .item
                .authors
                .iter()
                .any(|a| owned_books.contains(&(plain(&t.item.title), plain(a))))
    });

    let (parts, hits): (Vec<_>, Vec<_>) = hits
        .into_iter()
        .partition(|hit| matches!(hit, SearchHit::TvSeason(_) | SearchHit::TvEpisode(_)));

    let mut turns = Turns::default();
    let mut ranked: Vec<(Rank, WallEntry)> = Vec::new();
    for hit in hits {
        let pool = match hit {
            SearchHit::Movie(_) | SearchHit::TvShow(_) => Pool::LibraryVideo,
            _ => Pool::LibraryOther,
        };
        let rank = turns.take(match_tier(hit_name(&hit), &query), pool);
        ranked.push((rank, WallEntry::Library { hit: Box::new(hit) }));
    }
    for item in catalogue {
        let pool = if item.item.media_type == "book" {
            Pool::OtherBook
        } else {
            Pool::OtherVideo
        };
        let tier = item
            .item
            .authors
            .iter()
            .map(|author| match_tier(author, &query))
            .chain([match_tier(&item.item.title, &query)])
            .min()
            .unwrap_or(Tier::Other);
        let rank = turns.take(tier, pool);
        ranked.push((
            rank,
            WallEntry::Catalogue {
                item: Box::new(item),
            },
        ));
    }
    ranked.sort_by_key(|(rank, _)| *rank);
    let parts = parts
        .into_iter()
        .map(|hit| WallEntry::Library { hit: Box::new(hit) });
    ranked
        .into_iter()
        .map(|(_, entry)| entry)
        .chain(parts)
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Tier {
    Named,
    Starts,
    Word,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Pool {
    LibraryVideo,
    OtherVideo,
    LibraryOther,
    OtherBook,
}

impl Pool {
    fn spacing(self) -> u32 {
        match self {
            Self::LibraryVideo => 2,
            Self::OtherVideo => 3,
            Self::LibraryOther => 4,
            Self::OtherBook => 8,
        }
    }
}

type Rank = (Tier, u32, Pool);

#[derive(Default)]
struct Turns([[u32; 4]; 4]);

impl Turns {
    fn take(&mut self, tier: Tier, pool: Pool) -> Rank {
        let taken = &mut self.0[tier as usize][pool as usize];
        *taken += 1;
        (tier, *taken * pool.spacing(), pool)
    }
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

fn match_tier(name: &str, query: &str) -> Tier {
    let name = plain(name);
    let bare = without_article(&name);
    if name == query || bare == query {
        Tier::Named
    } else if name.starts_with(query) || bare.starts_with(query) {
        Tier::Starts
    } else if name.contains(&format!(" {query}")) {
        Tier::Word
    } else {
        Tier::Other
    }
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

fn hit_id(hit: &SearchHit) -> Option<&str> {
    match hit {
        SearchHit::Book(b) => Some(&b.id),
        SearchHit::Movie(m) => Some(&m.id),
        SearchHit::TvShow(s) => Some(&s.id),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::search::SeriesDocument;

    fn series(name: &str) -> SearchHit {
        SearchHit::Series(SeriesDocument {
            id: name.into(),
            name: name.into(),
            book_count: 1,
            wanting: false,
        })
    }

    fn known(media_type: &str, title: &str, author: Option<&str>) -> DiscoverItemWithStatus {
        DiscoverItemWithStatus {
            item: to_item(CatalogueTitle {
                media_type: media_type.into(),
                provider_id: 1,
                title: title.into(),
                author: author.map(Into::into),
                art: None,
                year: None,
            }),
            library_id: None,
            want_status: None,
            is_in_library: None,
        }
    }

    fn names(
        query: &str,
        hits: Vec<SearchHit>,
        titles: Vec<DiscoverItemWithStatus>,
    ) -> Vec<String> {
        arrange(query, hits, titles)
            .iter()
            .map(|entry| match entry {
                WallEntry::Library { hit } => format!("own {}", hit_name(hit)),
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
                vec![series("Box Office"), series("Officer")],
                vec![
                    known("tv", "The Office", None),
                    known("movie", "Office Space", None),
                    known("book", "Box Office Poison", None),
                ],
            ),
            [
                "tv The Office",
                "movie Office Space",
                "own Officer",
                "own Box Office",
                "book Box Office Poison",
            ],
        );
    }

    #[test]
    fn films_take_more_turns_than_books() {
        let films = ["Dune One", "Dune Two", "Dune Three"];
        assert_eq!(
            names(
                "dune",
                vec![],
                films
                    .iter()
                    .map(|t| known("movie", t, None))
                    .chain([known("book", "Dune Messiah", None)])
                    .collect(),
            ),
            [
                "movie Dune One",
                "movie Dune Two",
                "book Dune Messiah",
                "movie Dune Three",
            ],
        );
    }

    #[test]
    fn an_authors_name_brings_their_books() {
        assert_eq!(
            names(
                "gaiman",
                vec![],
                vec![
                    known("book", "Stardust", Some("Neil Gaiman")),
                    known("movie", "Dream Dangerously: Gaiman", None),
                ],
            ),
            ["movie Dream Dangerously: Gaiman", "book Stardust"],
        );
    }
}

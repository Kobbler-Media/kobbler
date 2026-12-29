//! Titles in English that are new to watch at home. TMDB lists films and shows apart, so the two
//! lists are read side by side and dealt out as one.

use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::video_metadata::VideoProviderError;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_metadata::video_metadata::tmdb::new_releases::{
    LAST_PAGE, PAGE_SIZE, ReleaseOrder, ReleaseQuery,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use std::cmp::Ordering;
use time::{Duration, OffsetDateTime};
use tracing::warn;

use crate::discover_items::{DiscoverItem, movie_to_discover_item, tv_to_discover_item};

pub const SECTION_KEY: &str = "new_releases";
const CACHE_PROVIDER: &str = "new_releases";
const CACHE_TTL: Duration = Duration::hours(6);

/// How many titles TMDB lets one list reach.
const LIST_LEN: usize = LAST_PAGE as usize * PAGE_SIZE;
/// The longest stretch over which a film's premiere still tells a reissue from a new release.
const RECENT: Duration = Duration::days(365);

const ROW_LEN: usize = 20;
const ROW_DAYS: i64 = 90;
/// Far more people rate films than shows on TMDB, so one bar for both leaves hardly any shows.
const ROW_MOVIE_VOTES: u32 = 50;
const ROW_TV_VOTES: u32 = 10;

/// A genre by the name people pick, and what TMDB calls it for films and for shows.
pub struct Genre {
    pub name: &'static str,
    movie: Option<u32>,
    tv: Option<u32>,
}

const fn genre(name: &'static str, movie: Option<u32>, tv: Option<u32>) -> Genre {
    Genre { name, movie, tv }
}

pub static GENRES: &[Genre] = &[
    genre("Action", Some(28), Some(10759)),
    genre("Animation", Some(16), Some(16)),
    genre("Comedy", Some(35), Some(35)),
    genre("Crime", Some(80), Some(80)),
    genre("Documentary", Some(99), Some(99)),
    genre("Drama", Some(18), Some(18)),
    genre("Family", Some(10751), Some(10751)),
    genre("Fantasy", Some(14), Some(10765)),
    genre("History", Some(36), None),
    genre("Horror", Some(27), None),
    genre("Music", Some(10402), None),
    genre("Mystery", Some(9648), Some(9648)),
    genre("Reality", None, Some(10764)),
    genre("Romance", Some(10749), None),
    genre("Science Fiction", Some(878), Some(10765)),
    genre("Thriller", Some(53), None),
    genre("War", Some(10752), Some(10768)),
    genre("Western", Some(37), Some(37)),
];

pub fn genre_named(name: &str) -> Option<&'static Genre> {
    GENRES.iter().find(|g| g.name == name)
}

pub struct Filter {
    pub movies: bool,
    pub shows: bool,
    pub region: String,
    pub days: i64,
    pub order: ReleaseOrder,
    pub min_votes: u32,
    pub min_score: Option<f64>,
    pub genre: Option<&'static Genre>,
    pub service_id: Option<i32>,
}

/// How far each list has been read; `None` once it has run out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Cursor {
    movies: Option<usize>,
    shows: Option<usize>,
}

impl Cursor {
    pub const START: Cursor = Cursor {
        movies: Some(0),
        shows: Some(0),
    };

    pub fn parse(s: &str) -> Option<Self> {
        let offset = |part: &str| match part {
            "-" => Some(None),
            n => n.parse().ok().map(Some),
        };
        let (movies, shows) = s.split_once('.')?;
        Some(Self {
            movies: offset(movies)?,
            shows: offset(shows)?,
        })
    }

    fn encode(self) -> Option<String> {
        if self.movies.is_none() && self.shows.is_none() {
            return None;
        }
        let part = |offset: Option<usize>| offset.map_or("-".to_string(), |n| n.to_string());
        Some(format!("{}.{}", part(self.movies), part(self.shows)))
    }
}

pub struct Releases {
    pub items: Vec<DiscoverItem>,
    pub next_cursor: Option<String>,
}

pub async fn list(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    filter: &Filter,
    from: Cursor,
    limit: usize,
) -> Result<Releases, VideoProviderError> {
    let until = OffsetDateTime::now_utc().date();
    let query = ReleaseQuery {
        region: filter.region.clone(),
        since: until - Duration::days(filter.days),
        until,
        order: filter.order,
        min_votes: filter.min_votes,
        min_score: filter.min_score,
        genre_id: None,
        service_id: filter.service_id,
    };
    // A genre only one of the two has leaves the other list out.
    let in_genre = |id: fn(&Genre) -> Option<u32>| match filter.genre {
        None => Some(query.clone()),
        Some(genre) => id(genre).map(|id| ReleaseQuery {
            genre_id: Some(id),
            ..query.clone()
        }),
    };
    let movies = in_genre(|g| g.movie)
        .filter(|_| filter.movies)
        .map_or(vec![], recent_first);
    let shows = Vec::from_iter(in_genre(|g| g.tv).filter(|_| filter.shows));
    let source = Source { pool, tmdb };
    let mut movies = Feed::new(&source, Kind::Movie, &movies, from.movies);
    let mut shows = Feed::new(&source, Kind::Show, &shows, from.shows);

    let items = deal(&mut movies, &mut shows, limit, |dealt, movie, show| {
        match filter.order {
            // Popularity isn't on one scale: a nightly show outranks most films.
            ReleaseOrder::Popular => dealt % 2 == 0,
            ReleaseOrder::Newest => movie.release_date >= show.release_date,
            ReleaseOrder::Rating => movie.rating.partial_cmp(&show.rating) != Some(Ordering::Less),
        }
    })
    .await?;
    let cursor = Cursor {
        movies: movies.position(),
        shows: shows.position(),
    };
    Ok(Releases {
        items,
        next_cursor: cursor.encode(),
    })
}

/// Splits a long newest-first list so that its first year leaves out reissues as a short one does.
/// Other orders can't be read in stretches.
fn recent_first(query: ReleaseQuery) -> Vec<ReleaseQuery> {
    let recent = query.until - RECENT;
    if query.order != ReleaseOrder::Newest || query.since >= recent {
        return vec![query];
    }
    let older = ReleaseQuery {
        until: recent - Duration::days(1),
        ..query.clone()
    };
    vec![
        ReleaseQuery {
            since: recent,
            ..query
        },
        older,
    ]
}

/// The row on Home: the newest films and the newest shows by turns.
pub async fn row(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    region: &str,
) -> Result<Vec<DiscoverItem>, VideoProviderError> {
    let until = OffsetDateTime::now_utc().date();
    let query = |min_votes| ReleaseQuery {
        region: region.to_string(),
        since: until - Duration::days(ROW_DAYS),
        until,
        order: ReleaseOrder::Newest,
        min_votes,
        min_score: None,
        genre_id: None,
        service_id: None,
    };
    let source = Source { pool, tmdb };
    let (movies, shows) = ([query(ROW_MOVIE_VOTES)], [query(ROW_TV_VOTES)]);
    let mut movies = Feed::new(&source, Kind::Movie, &movies, Some(0));
    let mut shows = Feed::new(&source, Kind::Show, &shows, Some(0));
    deal(&mut movies, &mut shows, ROW_LEN, |dealt, _, _| {
        dealt % 2 == 0
    })
    .await
}

async fn deal(
    movies: &mut Feed<'_>,
    shows: &mut Feed<'_>,
    limit: usize,
    movie_next: impl Fn(usize, &DiscoverItem, &DiscoverItem) -> bool,
) -> Result<Vec<DiscoverItem>, VideoProviderError> {
    let mut items = Vec::with_capacity(limit);
    loop {
        // Also after the last title, so the cursor knows whether anything is left.
        tokio::try_join!(movies.advance(), shows.advance())?;
        if items.len() == limit {
            return Ok(items);
        }
        let from_movies = match (movies.head(), shows.head()) {
            (Some(movie), Some(show)) => movie_next(items.len(), movie, show),
            (Some(_), None) => true,
            (None, Some(_)) => false,
            (None, None) => return Ok(items),
        };
        items.extend(if from_movies {
            movies.take()
        } else {
            shows.take()
        });
    }
}

#[derive(Clone, Copy)]
enum Kind {
    Movie,
    Show,
}

struct Stretch {
    path: String,
    since: String,
    until: String,
}

/// TMDB lists read one after another, a title at a time. Each takes up `LIST_LEN` offsets.
struct Feed<'a> {
    source: &'a Source<'a>,
    kind: Kind,
    stretches: Vec<Stretch>,
    offset: Option<usize>,
    page: Option<(usize, CachedPage)>,
}

impl<'a> Feed<'a> {
    fn new(
        source: &'a Source<'a>,
        kind: Kind,
        queries: &[ReleaseQuery],
        offset: Option<usize>,
    ) -> Self {
        let stretches = queries
            .iter()
            .map(|q| Stretch {
                path: match kind {
                    Kind::Movie => q.movie_path(),
                    Kind::Show => q.tv_path(),
                },
                since: q.since.to_string(),
                until: q.until.to_string(),
            })
            .collect();
        Self {
            source,
            kind,
            stretches,
            offset,
            page: None,
        }
    }

    /// Moves to the next title that came out within the window. TMDB also matches a film on a later
    /// disc or reissue, and then gives the date it first came out.
    async fn advance(&mut self) -> Result<(), VideoProviderError> {
        while let Some(offset) = self.offset {
            let list = offset / LIST_LEN;
            let Some(stretch) = self.stretches.get(list) else {
                self.offset = None;
                break;
            };
            let number = offset / PAGE_SIZE;
            let in_list = number % LAST_PAGE as usize;
            if self.page.as_ref().is_none_or(|(held, _)| *held != number) {
                let page = self.source.page(self.kind, &stretch.path, in_list).await?;
                self.page = Some((number, page));
            }
            let Some((_, page)) = &self.page else { break };
            let Some(item) = page.items.get(offset % PAGE_SIZE) else {
                self.offset = Some(if in_list + 1 < page.total_pages as usize {
                    (number + 1) * PAGE_SIZE
                } else {
                    (list + 1) * LIST_LEN
                });
                continue;
            };
            let date = item.release_date.as_deref().unwrap_or_default();
            if stretch.since.as_str() <= date && date <= stretch.until.as_str() {
                break;
            }
            self.offset = Some(offset + 1);
        }
        Ok(())
    }

    fn head(&self) -> Option<&DiscoverItem> {
        self.page.as_ref()?.1.items.get(self.offset? % PAGE_SIZE)
    }

    fn take(&mut self) -> Option<DiscoverItem> {
        let item = self.head()?.clone();
        self.offset = self.offset.map(|n| n + 1);
        Some(item)
    }

    fn position(&self) -> Option<usize> {
        self.offset
    }
}

#[derive(Serialize, Deserialize)]
struct CachedPage {
    total_pages: u32,
    items: Vec<DiscoverItem>,
}

struct Source<'a> {
    pool: &'a PgPool,
    tmdb: &'a TmdbProvider,
}

impl Source<'_> {
    /// Pages are kept so that scrolling on reads the same lists the first titles came from.
    async fn page(
        &self,
        kind: Kind,
        path: &str,
        number: usize,
    ) -> Result<CachedPage, VideoProviderError> {
        let page = number as u32 + 1;
        let key = format!("{path}&page={page}");
        if let Ok(Some(held)) = metadata_cache::get(self.pool, CACHE_PROVIDER, &key).await
            && let Ok(held) = serde_json::from_value(held)
        {
            return Ok(held);
        }
        let fetched = match kind {
            Kind::Movie => {
                let page = self.tmdb.movie_releases(path, page).await?;
                cached(page.total_pages, page.titles, movie_to_discover_item)
            }
            Kind::Show => {
                let page = self.tmdb.tv_releases(path, page).await?;
                cached(page.total_pages, page.titles, tv_to_discover_item)
            }
        };
        let expires = OffsetDateTime::now_utc() + CACHE_TTL;
        if let Err(e) =
            metadata_cache::set(self.pool, CACHE_PROVIDER, &key, &json!(fetched), expires).await
        {
            warn!("Failed to cache new releases: {e}");
        }
        Ok(fetched)
    }
}

fn cached<T>(
    total_pages: u32,
    titles: Vec<(T, Option<String>)>,
    to_item: fn(T) -> DiscoverItem,
) -> CachedPage {
    CachedPage {
        total_pages,
        items: titles
            .into_iter()
            .map(|(title, release_date)| DiscoverItem {
                release_date,
                ..to_item(title)
            })
            .collect(),
    }
}

//! The lists behind Home's discover rows. TMDB lists films and shows apart, so the two are read
//! side by side and dealt out as one.

use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::video_metadata::VideoProviderError;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use kobbler_metadata::video_metadata::tmdb::title_lists::{
    LAST_PAGE, ListedTitle, Narrow, PAGE_SIZE, ReleaseOrder, TitleList, TitleQuery,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use std::cmp::Ordering;
use std::collections::HashSet;
use time::{Date, Duration, OffsetDateTime};
use tracing::warn;

use crate::discover_items::{DiscoverItem, movie_to_discover_item, title_key, tv_to_discover_item};

pub const NEW_RELEASES: &str = "new_releases";
const CACHE_PROVIDER: &str = "title_lists";
const CACHE_TTL: Duration = Duration::hours(6);

/// How many titles TMDB lets one list reach.
const LIST_LEN: usize = LAST_PAGE as usize * PAGE_SIZE;
/// The longest stretch over which a film's premiere still tells a reissue from a new release.
const RECENT: Duration = Duration::days(365);

/// How far Trending goes. A narrow choice reads all of it to find its titles, and what ranks lower
/// is hardly trending.
const TRENDING_PAGES: usize = 10;

/// Kept for a row: more than it shows, so that leaving out what someone has still fills it.
pub const ROW_LEN: usize = 60;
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

impl Genre {
    /// Which of films and shows TMDB files under it, as `type` names them.
    pub fn kinds(&self) -> Vec<&'static str> {
        [("movie", self.movie), ("tv", self.tv)]
            .into_iter()
            .filter_map(|(kind, id)| id.map(|_| kind))
            .collect()
    }

    /// What titles of it are filed under: TMDB lumps some genres together for shows.
    pub fn names(&self) -> Vec<&'static str> {
        let for_shows = match self.name {
            "Action" => Some("Action & Adventure"),
            "Fantasy" | "Science Fiction" => Some("Sci-Fi & Fantasy"),
            "War" => Some("War & Politics"),
            _ => None,
        };
        std::iter::once(self.name).chain(for_shows).collect()
    }
}

pub fn genre_named(name: &str) -> Option<&'static Genre> {
    GENRES.iter().find(|g| g.name == name)
}

pub struct Filter {
    pub list: TitleList,
    pub movies: bool,
    pub shows: bool,
    pub region: String,
    pub days: Option<i64>,
    /// Set, these stand in for `days`.
    pub from: Option<Date>,
    pub to: Option<Date>,
    pub order: ReleaseOrder,
    pub min_votes: u32,
    pub min_score: Option<f64>,
    pub genre: Option<&'static Genre>,
    pub narrow: Narrow,
}

impl Filter {
    fn window(&self, today: Date) -> (Option<Date>, Option<Date>) {
        let (days, given) = match (self.from, self.to) {
            (None, None) => (self.days.map(Duration::days), None),
            (from, _) => (None, from),
        };
        if self.list == TitleList::Upcoming {
            let tomorrow = today + Duration::days(1);
            let since = given.map_or(tomorrow, |from| from.max(tomorrow));
            return (Some(since), self.to.or(days.map(|days| today + days)));
        }
        let since = given.or(days.map(|days| today - days));
        // Newest first would otherwise open on titles announced for years from now.
        let dated = since.is_some() || self.order == ReleaseOrder::Newest;
        (since, self.to.or(dated.then_some(today)))
    }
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

    fn unless_over(self) -> Option<Self> {
        (self.movies.is_some() || self.shows.is_some()).then_some(self)
    }

    pub fn encode(self) -> String {
        let part = |offset: Option<usize>| offset.map_or("-".to_string(), |n| n.to_string());
        format!("{}.{}", part(self.movies), part(self.shows))
    }
}

pub struct Releases {
    pub items: Vec<DiscoverItem>,
    pub next: Option<Cursor>,
}

pub async fn list(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    filter: &Filter,
    from: Cursor,
    limit: usize,
) -> Result<Releases, VideoProviderError> {
    let today = OffsetDateTime::now_utc().date();
    let (since, until) = filter.window(today);
    let query = TitleQuery {
        list: filter.list,
        region: filter.region.clone(),
        since,
        until,
        order: filter.order,
        min_votes: filter.min_votes,
        min_score: filter.min_score,
        genre_id: None,
        narrow: filter.narrow.clone(),
    };
    // A genre only one of the two has leaves the other list out.
    let in_genre = |id: fn(&Genre) -> Option<u32>| match filter.genre {
        None => Some(query.clone()),
        Some(genre) => id(genre).map(|id| TitleQuery {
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
            _ if filter.list == TitleList::Trending => dealt % 2 == 0,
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
        next: cursor.unless_over(),
    })
}

/// Splits a long newest-first list so that its first year leaves out reissues as a short one does.
/// Other orders can't be read in stretches.
fn recent_first(query: TitleQuery) -> Vec<TitleQuery> {
    let Some(until) = query.until else {
        return vec![query];
    };
    let recent = until - RECENT;
    if query.list != TitleList::New
        || query.order != ReleaseOrder::Newest
        || query.since.is_some_and(|since| since >= recent)
    {
        return vec![query];
    }
    let older = TitleQuery {
        until: Some(recent - Duration::days(1)),
        ..query.clone()
    };
    vec![
        TitleQuery {
            since: Some(recent),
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
    language: Option<String>,
) -> Result<Vec<DiscoverItem>, VideoProviderError> {
    let until = OffsetDateTime::now_utc().date();
    let query = |min_votes| TitleQuery {
        list: TitleList::New,
        region: region.to_string(),
        since: Some(until - Duration::days(ROW_DAYS)),
        until: Some(until),
        order: ReleaseOrder::Newest,
        min_votes,
        min_score: None,
        genre_id: None,
        narrow: Narrow {
            language: language.clone(),
            ..Default::default()
        },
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
    // TMDB reorders its lists between pages, so a title can turn up on two of them.
    let mut dealt = HashSet::new();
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
        let next = if from_movies {
            movies.take()
        } else {
            shows.take()
        };
        items.extend(next.filter(|item| dealt.insert(title_key(item))));
    }
}

#[derive(Clone, Copy)]
enum Kind {
    Movie,
    Show,
}

struct Stretch {
    path: String,
    query: TitleQuery,
}

impl Stretch {
    fn max_pages(&self) -> usize {
        match self.query.list {
            TitleList::Trending => TRENDING_PAGES,
            _ => LAST_PAGE as usize,
        }
    }

    /// Whether a title TMDB listed belongs. It matches a film on a later disc or reissue too, and
    /// then gives the date it first came out; Trending it doesn't narrow at all.
    fn holds(&self, title: &CachedTitle) -> bool {
        let q = &self.query;
        let in_window = || {
            let date = title.item.release_date.as_deref().unwrap_or_default();
            q.since.is_none_or(|since| *since.to_string() <= *date)
                && q.until
                    .is_none_or(|until| !date.is_empty() && *date <= *until.to_string())
        };
        match q.list {
            TitleList::New => in_window(),
            TitleList::Popular | TitleList::Upcoming => true,
            TitleList::Trending => {
                in_window()
                    && q.genre_id.is_none_or(|id| title.genre_ids.contains(&id))
                    && (q.narrow.language.is_none() || q.narrow.language == title.language)
                    && q.min_score
                        .is_none_or(|min| title.item.rating.unwrap_or_default() >= min)
                    && title.item.rating_count.unwrap_or_default() as u32 >= q.min_votes
            }
        }
    }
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
        queries: &[TitleQuery],
        offset: Option<usize>,
    ) -> Self {
        let stretches = queries
            .iter()
            .map(|q| Stretch {
                path: match kind {
                    Kind::Movie => q.movie_path(),
                    Kind::Show => q.tv_path(),
                },
                query: q.clone(),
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

    /// Moves to the next title that belongs in the list.
    async fn advance(&mut self) -> Result<(), VideoProviderError> {
        while let Some(offset) = self.offset {
            let list = offset / LIST_LEN;
            let Some(stretch) = self.stretches.get(list) else {
                self.offset = None;
                break;
            };
            let number = offset / PAGE_SIZE;
            let in_list = number % LAST_PAGE as usize;
            if in_list >= stretch.max_pages() {
                self.offset = Some((list + 1) * LIST_LEN);
                continue;
            }
            if self.page.as_ref().is_none_or(|(held, _)| *held != number) {
                let page = self.source.page(self.kind, &stretch.path, in_list).await?;
                self.page = Some((number, page));
            }
            let Some((_, page)) = &self.page else { break };
            let Some(title) = page.titles.get(offset % PAGE_SIZE) else {
                self.offset = Some(if in_list + 1 < page.total_pages as usize {
                    (number + 1) * PAGE_SIZE
                } else {
                    (list + 1) * LIST_LEN
                });
                continue;
            };
            if stretch.holds(title) {
                break;
            }
            self.offset = Some(offset + 1);
        }
        Ok(())
    }

    fn head(&self) -> Option<&DiscoverItem> {
        let title = self.page.as_ref()?.1.titles.get(self.offset? % PAGE_SIZE)?;
        Some(&title.item)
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
    titles: Vec<CachedTitle>,
}

#[derive(Serialize, Deserialize)]
struct CachedTitle {
    item: DiscoverItem,
    genre_ids: Vec<u32>,
    language: Option<String>,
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
                let page = self.tmdb.movie_titles(path, page).await?;
                cached(page.total_pages, page.titles, movie_to_discover_item)
            }
            Kind::Show => {
                let page = self.tmdb.tv_titles(path, page).await?;
                cached(page.total_pages, page.titles, tv_to_discover_item)
            }
        };
        let expires = OffsetDateTime::now_utc() + CACHE_TTL;
        if let Err(e) =
            metadata_cache::set(self.pool, CACHE_PROVIDER, &key, &json!(fetched), expires).await
        {
            warn!("Failed to cache a title list: {e}");
        }
        Ok(fetched)
    }
}

fn cached<T>(
    total_pages: u32,
    titles: Vec<ListedTitle<T>>,
    to_item: fn(T) -> DiscoverItem,
) -> CachedPage {
    CachedPage {
        total_pages,
        titles: titles
            .into_iter()
            .map(|listed| CachedTitle {
                item: DiscoverItem {
                    release_date: listed.date,
                    ..to_item(listed.title)
                },
                genre_ids: listed.genre_ids,
                language: listed.language,
            })
            .collect(),
    }
}

//! The lists of films and shows that Home shows the start of, a page at a time.

use time::{Date, Duration};

use super::{TmdbProvider, TmdbSearchResponse, TmdbTvSearchResponse};
use crate::video_metadata::VideoProviderError;
use crate::video_metadata::types::{MovieResult, TvShowResult};

/// TMDB serves no page past this one.
pub const LAST_PAGE: u32 = 500;
pub const PAGE_SIZE: usize = 20;

/// A film reaches homes within a year of its premiere; one that premiered earlier is a reissue.
const PREMIERE_TO_HOME: Duration = Duration::days(365);
const TV_NEWS_AND_TALK: &str = "10763,10767";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TitleList {
    /// New to watch at home: films out on digital or disc, and shows that premiered.
    New,
    Popular,
    /// Not out yet, the most looked forward to first.
    Upcoming,
    /// TMDB can't narrow or order this one.
    Trending,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReleaseOrder {
    Newest,
    Popular,
    Rating,
}

#[derive(Debug, Clone)]
pub struct TitleQuery {
    pub list: TitleList,
    pub region: String,
    pub since: Option<Date>,
    pub until: Option<Date>,
    pub order: ReleaseOrder,
    pub min_votes: u32,
    pub min_score: Option<f64>,
    pub genre_id: Option<u32>,
    pub narrow: Narrow,
}

/// What else a list can be held to. Ids are TMDB's; several mean any of them.
#[derive(Debug, Clone, Default)]
pub struct Narrow {
    /// Watch providers.
    pub services: Vec<u32>,
    pub keywords: Vec<u32>,
    pub without_keywords: Vec<u32>,
    /// ISO 639-1.
    pub language: Option<String>,
    pub runtime_min: Option<u32>,
    pub runtime_max: Option<u32>,
    /// Films only.
    pub studio: Option<u32>,
    /// A US film rating. Films only: TMDB can't narrow shows by rating.
    pub certificate: Option<String>,
    /// Shows only.
    pub network: Option<u32>,
    /// Shows only.
    pub status: Option<ShowStatus>,
    /// Trending today rather than this week.
    pub today: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShowStatus {
    Returning,
    Ended,
    Cancelled,
}

impl ShowStatus {
    fn tmdb(self) -> u8 {
        match self {
            Self::Returning => 0,
            Self::Ended => 3,
            Self::Cancelled => 4,
        }
    }
}

impl Narrow {
    fn language(&self) -> &str {
        self.language.as_deref().unwrap_or("en")
    }
}

fn any_of(ids: &[u32]) -> String {
    let ids: Vec<String> = ids.iter().map(u32::to_string).collect();
    ids.join("%7C")
}

impl TitleQuery {
    pub fn movie_path(&self) -> String {
        let mut path = match self.list {
            TitleList::New => {
                let mut path = self.path("movie", "release_date");
                path.push_str(&format!("&region={}&with_release_type=4%7C5", self.region));
                if let Some(since) = self.since {
                    path.push_str(&format!(
                        "&primary_release_date.gte={}",
                        since - PREMIERE_TO_HOME
                    ));
                }
                path
            }
            TitleList::Popular | TitleList::Upcoming => self.path("movie", "primary_release_date"),
            TitleList::Trending => return self.trending_path("movie"),
        };
        if let Some(studio) = self.narrow.studio {
            path.push_str(&format!("&with_companies={studio}"));
        }
        if let Some(certificate) = &self.narrow.certificate {
            path.push_str(&format!(
                "&certification_country=US&certification={certificate}"
            ));
        }
        path
    }

    pub fn tv_path(&self) -> String {
        let mut path = match self.list {
            TitleList::New => format!(
                "{}&without_genres={TV_NEWS_AND_TALK}",
                self.path("tv", "first_air_date")
            ),
            TitleList::Popular | TitleList::Upcoming => self.path("tv", "first_air_date"),
            TitleList::Trending => return self.trending_path("tv"),
        };
        if let Some(network) = self.narrow.network {
            path.push_str(&format!("&with_networks={network}"));
        }
        if let Some(status) = self.narrow.status {
            path.push_str(&format!("&with_status={}", status.tmdb()));
        }
        path
    }

    fn trending_path(&self, media: &str) -> String {
        let window = if self.narrow.today { "day" } else { "week" };
        format!("/trending/{media}/{window}?language=en-US")
    }

    fn path(&self, media: &str, date_field: &str) -> String {
        let sort = match self.order {
            ReleaseOrder::Newest => date_field,
            ReleaseOrder::Popular => "popularity",
            ReleaseOrder::Rating => "vote_average",
        };
        let mut path = format!(
            "/discover/{media}?sort_by={sort}.desc&language=en-US&include_adult=false\
             &vote_count.gte={}",
            self.min_votes
        );
        if let Some(since) = self.since {
            path.push_str(&format!("&{date_field}.gte={since}"));
        }
        if let Some(until) = self.until {
            path.push_str(&format!("&{date_field}.lte={until}"));
        }
        if let Some(score) = self.min_score {
            path.push_str(&format!("&vote_average.gte={score}"));
        }
        if let Some(genre) = self.genre_id {
            path.push_str(&format!("&with_genres={genre}"));
        }
        let n = &self.narrow;
        if !n.services.is_empty() {
            path.push_str(&format!(
                "&with_watch_providers={}&watch_region={}&with_watch_monetization_types=flatrate",
                any_of(&n.services),
                self.region
            ));
        }
        if !n.keywords.is_empty() {
            path.push_str(&format!("&with_keywords={}", any_of(&n.keywords)));
        }
        if !n.without_keywords.is_empty() {
            path.push_str(&format!(
                "&without_keywords={}",
                any_of(&n.without_keywords)
            ));
        }
        if n.language.is_some() || self.list == TitleList::New {
            path.push_str(&format!("&with_original_language={}", n.language()));
        }
        if let Some(minutes) = n.runtime_min {
            path.push_str(&format!("&with_runtime.gte={minutes}"));
        }
        if let Some(minutes) = n.runtime_max {
            path.push_str(&format!("&with_runtime.lte={minutes}"));
        }
        path
    }
}

pub struct ListedTitle<T> {
    pub title: T,
    /// The date TMDB gives for it in the asked region.
    pub date: Option<String>,
    pub genre_ids: Vec<u32>,
    pub language: Option<String>,
}

pub struct TitlePage<T> {
    pub total_pages: u32,
    pub titles: Vec<ListedTitle<T>>,
}

type Facts = (Option<String>, Vec<u32>, Option<String>);

fn listed<T>(titles: Vec<T>, facts: Vec<Facts>) -> Vec<ListedTitle<T>> {
    titles
        .into_iter()
        .zip(facts)
        .map(|(title, (date, genre_ids, language))| ListedTitle {
            title,
            date,
            genre_ids,
            language,
        })
        .collect()
}

impl TmdbProvider {
    pub async fn movie_titles(
        &self,
        path: &str,
        page: u32,
    ) -> Result<TitlePage<MovieResult>, VideoProviderError> {
        let resp: TmdbSearchResponse = self.title_page(path, page).await?;
        let facts = resp
            .results
            .iter()
            .map(|m| {
                (
                    m.release_date.clone(),
                    m.genre_ids.clone(),
                    m.original_language.clone(),
                )
            })
            .collect();
        Ok(TitlePage {
            total_pages: resp.total_pages,
            titles: listed(Self::movies_from_search(resp), facts),
        })
    }

    pub async fn tv_titles(
        &self,
        path: &str,
        page: u32,
    ) -> Result<TitlePage<TvShowResult>, VideoProviderError> {
        let resp: TmdbTvSearchResponse = self.title_page(path, page).await?;
        let facts = resp
            .results
            .iter()
            .map(|s| {
                (
                    s.first_air_date.clone(),
                    s.genre_ids.clone(),
                    s.original_language.clone(),
                )
            })
            .collect();
        Ok(TitlePage {
            total_pages: resp.total_pages,
            titles: listed(Self::tv_from_search(resp), facts),
        })
    }

    async fn title_page<T: serde::de::DeserializeOwned>(
        &self,
        path: &str,
        page: u32,
    ) -> Result<T, VideoProviderError> {
        self.fetch(&format!("{path}&page={page}")).await
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct Named {
    pub id: u32,
    pub name: String,
}

#[derive(serde::Deserialize)]
struct NamedResults {
    results: Vec<Named>,
}

/// What a list is narrowed by that people pick by name.
#[derive(Debug, Clone, Copy)]
pub enum NamedKind {
    Keyword,
    Studio,
}

impl NamedKind {
    fn tmdb(self) -> &'static str {
        match self {
            Self::Keyword => "keyword",
            Self::Studio => "company",
        }
    }
}

impl TmdbProvider {
    pub async fn find_named(
        &self,
        kind: NamedKind,
        text: &str,
    ) -> Result<Vec<Named>, VideoProviderError> {
        let path = format!(
            "/search/{}?query={}",
            kind.tmdb(),
            urlencoding::encode(text)
        );
        Ok(self.fetch::<NamedResults>(&path).await?.results)
    }

    pub async fn named(&self, kind: NamedKind, id: u32) -> Result<Named, VideoProviderError> {
        self.fetch(&format!("/{}/{id}", kind.tmdb())).await
    }
}

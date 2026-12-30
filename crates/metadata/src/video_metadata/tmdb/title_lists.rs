//! The lists of films and shows that Home shows the start of, a page at a time.

use kobbler_core::http::{Paced, services};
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
    pub until: Date,
    pub order: ReleaseOrder,
    pub min_votes: u32,
    pub min_score: Option<f64>,
    pub genre_id: Option<u32>,
    /// A TMDB watch-provider id.
    pub service_id: Option<i32>,
}

impl TitleQuery {
    pub fn movie_path(&self) -> String {
        match self.list {
            TitleList::New => {
                let mut path = self.path("movie", "release_date");
                path.push_str(&format!(
                    "&with_original_language=en&region={}&with_release_type=4%7C5",
                    self.region
                ));
                if let Some(since) = self.since {
                    path.push_str(&format!(
                        "&primary_release_date.gte={}",
                        since - PREMIERE_TO_HOME
                    ));
                }
                path
            }
            TitleList::Popular => self.path("movie", "primary_release_date"),
            TitleList::Trending => trending_path("movie"),
        }
    }

    pub fn tv_path(&self) -> String {
        match self.list {
            TitleList::New => format!(
                "{}&with_original_language=en&without_genres={TV_NEWS_AND_TALK}",
                self.path("tv", "first_air_date")
            ),
            TitleList::Popular => self.path("tv", "first_air_date"),
            TitleList::Trending => trending_path("tv"),
        }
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
        // Newest first would otherwise open on titles announced for years from now.
        if self.since.is_some() || self.order == ReleaseOrder::Newest {
            path.push_str(&format!("&{date_field}.lte={}", self.until));
        }
        if let Some(score) = self.min_score {
            path.push_str(&format!("&vote_average.gte={score}"));
        }
        if let Some(genre) = self.genre_id {
            path.push_str(&format!("&with_genres={genre}"));
        }
        if let Some(service) = self.service_id {
            path.push_str(&format!(
                "&with_watch_providers={service}&watch_region={}\
                 &with_watch_monetization_types=flatrate",
                self.region
            ));
        }
        path
    }
}

fn trending_path(media: &str) -> String {
    format!("/trending/{media}/week?language=en-US")
}

pub struct ListedTitle<T> {
    pub title: T,
    /// The date TMDB gives for it in the asked region.
    pub date: Option<String>,
    pub genre_ids: Vec<u32>,
}

pub struct TitlePage<T> {
    pub total_pages: u32,
    pub titles: Vec<ListedTitle<T>>,
}

fn listed<T>(titles: Vec<T>, facts: Vec<(Option<String>, Vec<u32>)>) -> Vec<ListedTitle<T>> {
    titles
        .into_iter()
        .zip(facts)
        .map(|(title, (date, genre_ids))| ListedTitle {
            title,
            date,
            genre_ids,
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
            .map(|m| (m.release_date.clone(), m.genre_ids.clone()))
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
            .map(|s| (s.first_air_date.clone(), s.genre_ids.clone()))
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
        let key = self.require_key()?;
        let url = format!("{}{path}&page={page}", self.base_url);
        Ok(self
            .get(&url, key)
            .send_to(&services::TMDB)
            .await?
            .error_for_status()
            .map_err(VideoProviderError::Http)?
            .json()
            .await?)
    }
}

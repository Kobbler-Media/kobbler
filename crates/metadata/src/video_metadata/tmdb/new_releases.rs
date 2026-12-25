//! Titles new to watch at home: movies out on digital or disc, and shows that premiered.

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
pub enum ReleaseOrder {
    Newest,
    Popular,
    Rating,
}

#[derive(Debug, Clone)]
pub struct ReleaseQuery {
    pub region: String,
    pub since: Date,
    pub until: Date,
    pub order: ReleaseOrder,
    pub min_votes: u32,
    pub min_score: Option<f64>,
    pub genre_id: Option<u32>,
    /// A TMDB watch-provider id.
    pub service_id: Option<i32>,
}

impl ReleaseQuery {
    pub fn movie_path(&self) -> String {
        let Self {
            region,
            since,
            until,
            ..
        } = self;
        self.path(
            "movie",
            "release_date",
            &format!(
                "&region={region}&with_release_type=4%7C5&release_date.gte={since}\
                 &release_date.lte={until}&primary_release_date.gte={}",
                *since - PREMIERE_TO_HOME
            ),
        )
    }

    pub fn tv_path(&self) -> String {
        let Self { since, until, .. } = self;
        self.path(
            "tv",
            "first_air_date",
            &format!(
                "&first_air_date.gte={since}&first_air_date.lte={until}\
                 &without_genres={TV_NEWS_AND_TALK}"
            ),
        )
    }

    fn path(&self, media: &str, date_field: &str, window: &str) -> String {
        let sort = match self.order {
            ReleaseOrder::Newest => date_field,
            ReleaseOrder::Popular => "popularity",
            ReleaseOrder::Rating => "vote_average",
        };
        let mut path = format!(
            "/discover/{media}?sort_by={sort}.desc&language=en-US&include_adult=false\
             &with_original_language=en&vote_count.gte={}{window}",
            self.min_votes
        );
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

/// One page of titles, each with the date TMDB gives for it in the asked region.
pub struct ReleasePage<T> {
    pub total_pages: u32,
    pub titles: Vec<(T, Option<String>)>,
}

impl TmdbProvider {
    pub async fn movie_releases(
        &self,
        path: &str,
        page: u32,
    ) -> Result<ReleasePage<MovieResult>, VideoProviderError> {
        let resp: TmdbSearchResponse = self.release_page(path, page).await?;
        let dates: Vec<_> = resp
            .results
            .iter()
            .map(|m| m.release_date.clone())
            .collect();
        Ok(ReleasePage {
            total_pages: resp.total_pages,
            titles: Self::movies_from_search(resp)
                .into_iter()
                .zip(dates)
                .collect(),
        })
    }

    pub async fn tv_releases(
        &self,
        path: &str,
        page: u32,
    ) -> Result<ReleasePage<TvShowResult>, VideoProviderError> {
        let resp: TmdbTvSearchResponse = self.release_page(path, page).await?;
        let dates: Vec<_> = resp
            .results
            .iter()
            .map(|s| s.first_air_date.clone())
            .collect();
        Ok(ReleasePage {
            total_pages: resp.total_pages,
            titles: Self::tv_from_search(resp).into_iter().zip(dates).collect(),
        })
    }

    async fn release_page<T: serde::de::DeserializeOwned>(
        &self,
        path: &str,
        page: u32,
    ) -> Result<T, VideoProviderError> {
        let key = self.require_key()?;
        let url = format!("{}{path}&page={page}", self.base_url);
        let client = kobbler_core::http::ProviderClient::new(
            self.client.clone(),
            kobbler_core::http::provider_ids::TMDB,
        );
        Ok(client
            .execute(self.get(&url, key))
            .await?
            .error_for_status()
            .map_err(VideoProviderError::Http)?
            .json()
            .await?)
    }
}

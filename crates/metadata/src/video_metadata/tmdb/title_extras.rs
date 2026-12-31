//! What a title page shows besides the title's own details.

use kobbler_core::http::{Paced, services};
use serde::Deserialize;

use super::{TmdbExternalIds, TmdbProvider, TmdbSearchResponse, TmdbTvSearchResponse};
use crate::video_metadata::VideoProviderError;
use crate::video_metadata::types::{MovieResult, TvShowResult};

const APPEND: &str = "append_to_response=recommendations,similar,videos,external_ids&language=en-US\
                      &include_video_language=en,null";

pub struct TitleExtras<T> {
    pub recommendations: Vec<T>,
    pub similar: Vec<T>,
    pub trailer: Option<Trailer>,
    pub collection_id: Option<i64>,
    pub imdb_id: Option<String>,
}

pub struct Trailer {
    pub youtube_id: String,
    pub name: String,
}

pub struct Collection {
    pub name: String,
    pub films: Vec<MovieResult>,
}

#[derive(Deserialize)]
struct ExtrasResponse<L> {
    recommendations: Option<L>,
    similar: Option<L>,
    videos: Option<Videos>,
    external_ids: Option<TmdbExternalIds>,
    belongs_to_collection: Option<CollectionRef>,
}

#[derive(Deserialize)]
struct CollectionRef {
    id: i64,
}

#[derive(Deserialize)]
struct Videos {
    #[serde(default)]
    results: Vec<Video>,
}

#[derive(Deserialize)]
struct Video {
    site: String,
    #[serde(rename = "type")]
    kind: String,
    key: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    official: bool,
}

#[derive(Deserialize)]
struct CollectionResponse {
    name: String,
    #[serde(default)]
    parts: Vec<super::TmdbMovieSearchItem>,
}

/// The studio's own trailer, then anyone's, then a teaser.
fn pick_trailer(videos: Vec<Video>) -> Option<Trailer> {
    videos
        .into_iter()
        .filter(|v| v.site == "YouTube")
        .filter_map(|v| {
            let rank = match (v.kind.as_str(), v.official) {
                ("Trailer", true) => 0,
                ("Trailer", false) => 1,
                ("Teaser", _) => 2,
                _ => return None,
            };
            Some((rank, v))
        })
        .min_by_key(|(rank, _)| *rank)
        .map(|(_, v)| Trailer {
            youtube_id: v.key,
            name: v.name,
        })
}

fn extras<L, T>(resp: ExtrasResponse<L>, titles: fn(L) -> Vec<T>) -> TitleExtras<T> {
    TitleExtras {
        recommendations: resp.recommendations.map(titles).unwrap_or_default(),
        similar: resp.similar.map(titles).unwrap_or_default(),
        trailer: resp.videos.and_then(|v| pick_trailer(v.results)),
        collection_id: resp.belongs_to_collection.map(|c| c.id),
        imdb_id: resp
            .external_ids
            .and_then(|ids| ids.imdb_id)
            .filter(|id| !id.is_empty()),
    }
}

impl TmdbProvider {
    pub async fn movie_extras(
        &self,
        id: &str,
    ) -> Result<TitleExtras<MovieResult>, VideoProviderError> {
        let resp: ExtrasResponse<TmdbSearchResponse> =
            self.fetch(&format!("/movie/{id}?{APPEND}")).await?;
        Ok(extras(resp, Self::movies_from_search))
    }

    pub async fn tv_extras(
        &self,
        id: &str,
    ) -> Result<TitleExtras<TvShowResult>, VideoProviderError> {
        let resp: ExtrasResponse<TmdbTvSearchResponse> =
            self.fetch(&format!("/tv/{id}?{APPEND}")).await?;
        Ok(extras(resp, Self::tv_from_search))
    }

    /// A film series in the order it came out.
    pub async fn collection(&self, id: i64) -> Result<Collection, VideoProviderError> {
        let mut resp: CollectionResponse = self
            .fetch(&format!("/collection/{id}?language=en-US"))
            .await?;
        let dated = |film: &super::TmdbMovieSearchItem| {
            film.release_date.clone().filter(|date| !date.is_empty())
        };
        resp.parts
            .sort_by_key(|film| (dated(film).is_none(), dated(film)));
        Ok(Collection {
            name: resp.name,
            films: resp
                .parts
                .into_iter()
                .map(Self::movie_from_search)
                .collect(),
        })
    }

    pub(super) async fn fetch<T: serde::de::DeserializeOwned>(
        &self,
        path: &str,
    ) -> Result<T, VideoProviderError> {
        let key = self.require_key()?;
        Ok(self
            .get(&format!("{}{path}", self.base_url), key)
            .send_to(&services::TMDB)
            .await?
            .error_for_status()
            .map_err(VideoProviderError::Http)?
            .json()
            .await?)
    }
}

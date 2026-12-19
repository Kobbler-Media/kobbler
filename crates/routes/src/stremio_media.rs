//! The kobbler title a Stremio id names, so a Stremio play is recorded against it exactly as
//! kobbler's own Discover play would be, and its download is that title's release on disk.

use serde_json::json;
use uuid::Uuid;

use crate::stremio::library_target;
use kobbler_app::playback::debrid_stream::AutoCreateMedia;
use kobbler_app::state::AppState;
use kobbler_metadata::video_metadata::VideoProviderRegistry;

pub(super) struct StremioMedia {
    pub media_type: String,
    pub media_id: Option<Uuid>,
    pub auto_create: Option<AutoCreateMedia>,
}

pub(super) async fn media_of(
    state: &AppState,
    media_type: Option<&str>,
    stremio_id: Option<&str>,
) -> StremioMedia {
    let (Some(media_type), Some(stremio_id)) = (media_type, stremio_id) else {
        return untitled();
    };
    match library_target(&state.pool, media_type, stremio_id).await {
        (Some(movie), _) => return library("movie", movie),
        (_, Some(episode)) => return library("episode", episode),
        _ => {}
    }
    auto_create(state, media_type, stremio_id)
        .await
        .unwrap_or_else(untitled)
}

fn library(media_type: &str, id: Uuid) -> StremioMedia {
    StremioMedia {
        media_type: media_type.to_string(),
        media_id: Some(id),
        auto_create: None,
    }
}

/// A title no metadata provider knows still plays, under a media id of its own.
fn untitled() -> StremioMedia {
    StremioMedia {
        media_type: "movie".to_string(),
        media_id: Some(Uuid::new_v4()),
        auto_create: None,
    }
}

async fn auto_create(state: &AppState, media_type: &str, stremio_id: &str) -> Option<StremioMedia> {
    let mut parts = stremio_id.splitn(3, ':');
    let imdb_id = parts.next()?;
    let registry = VideoProviderRegistry::new(state.pool.clone());
    let (movies, shows) = registry.find_by_imdb_id(imdb_id).await.ok()?;
    match media_type {
        "movie" => {
            let tmdb_id = movies.first()?;
            let m = registry.get_movie("tmdb", tmdb_id).await.ok()?;
            Some(StremioMedia {
                media_type: "movie".to_string(),
                media_id: None,
                auto_create: Some(AutoCreateMedia {
                    title: m.title,
                    year: m.year.map(i32::from),
                    identifiers: Some(json!({ "tmdb_id": tmdb_id, "imdb_id": imdb_id })),
                    description: m.description,
                    poster_url: m.poster_url,
                    backdrop_url: m.backdrop_url,
                    genres: Some(m.genres),
                    rating: m.rating,
                    rating_count: m.rating_count,
                    runtime: m.runtime.and_then(|r| i32::try_from(r).ok()),
                    ..Default::default()
                }),
            })
        }
        "series" => {
            let season: u32 = parts.next()?.parse().ok()?;
            let episode: u32 = parts.next()?.parse().ok()?;
            let tmdb_id = shows.first()?;
            let s = registry.get_tv_show("tmdb", tmdb_id).await.ok()?;
            Some(StremioMedia {
                media_type: "tv".to_string(),
                media_id: None,
                auto_create: Some(AutoCreateMedia {
                    title: s.title,
                    year: s.year.map(i32::from),
                    identifiers: Some(json!({ "tmdb_id": tmdb_id, "imdb_id": imdb_id })),
                    description: s.description,
                    poster_url: s.poster_url,
                    backdrop_url: s.backdrop_url,
                    genres: Some(s.genres),
                    rating: s.rating,
                    rating_count: s.rating_count,
                    runtime: s.runtime.and_then(|r| i32::try_from(r).ok()),
                    network: s.network,
                    provider: Some("tmdb".to_string()),
                    provider_id: Some(tmdb_id.clone()),
                    season_number: Some(season),
                    episode_number: Some(episode),
                }),
            })
        }
        _ => None,
    }
}

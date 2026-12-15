//! Stremio never reports progress to an addon, so how far its player reads into an episode's
//! file stands in for it: once it reads well into the file, the episode it plays next is
//! warmed for the play its autoplay will ask for.

use std::time::Duration;

use axum::http::{HeaderMap, header};
use tracing::info;
use uuid::Uuid;

use crate::AppState;
use crate::routes::admin::stream_prewarm;
use crate::routes::stremio::{
    binge_group, episode_of, library_target, remember_listing, resolve_body, search,
};
use crate::routes::stremio_media::media_of;
use crate::video_metadata::VideoProviderRegistry;

/// A read starting past this share of the file means the episode is well under way.
const WARM_FROM: f64 = 0.6;
/// Players read an MKV's tail for its cues as they open it, which is no progress at all.
const WARM_BEFORE: f64 = 0.95;
/// Stremio's players read in large spans, minutes apart, and are the only touch a prewarm
/// gets until the next play claims it.
const HELD_UNTOUCHED: Duration = Duration::from_secs(30 * 60);

pub struct Watch {
    user_id: Uuid,
    stremio_id: String,
    binge_group: Option<String>,
    warming: bool,
    prewarm: Option<Uuid>,
}

/// Note that Stremio plays a series episode through this session.
pub(super) fn watching(
    state: &AppState,
    session_id: Uuid,
    user_id: Uuid,
    stremio_id: Option<&str>,
    episode: Option<nats_jobs::StreamEpisode>,
    binge_group: String,
) {
    let (Some(stremio_id), Some(_)) = (stremio_id, episode) else {
        return;
    };
    state
        .stremio_watches
        .entry(session_id)
        .or_insert_with(|| Watch {
            user_id,
            stremio_id: stremio_id.to_string(),
            binge_group: Some(binge_group),
            warming: false,
            prewarm: None,
        });
}

/// The watch of a session Stremio played before the API last started; a session no Stremio
/// series play reached is watched for nothing, so it is looked up once.
async fn rewatch(state: &AppState, session_id: Uuid) {
    let play = crate::repositories::stremio_plays::of_session(&state.pool, session_id)
        .await
        .ok()
        .flatten();
    let watch = match play {
        Some(p) => Watch {
            warming: episode_of(Some("series"), Some(&p.stremio_id)).is_none(),
            user_id: p.user_id,
            stremio_id: p.stremio_id,
            binge_group: None,
            prewarm: None,
        },
        None => Watch {
            user_id: Uuid::nil(),
            stremio_id: String::new(),
            binge_group: None,
            warming: true,
            prewarm: None,
        },
    };
    state.stremio_watches.entry(session_id).or_insert(watch);
}

/// A read of the session's file, given the response that served it.
pub(super) async fn on_read(state: &AppState, session_id: Uuid, served: &HeaderMap) {
    if !state.stremio_watches.contains_key(&session_id) {
        rewatch(state, session_id).await;
    }
    let Some(mut watch) = state.stremio_watches.get_mut(&session_id) else {
        return;
    };
    if let Some(prewarm) = watch.prewarm {
        stream_prewarm::keep_warm(state, prewarm);
    }
    if watch.warming || !read_from(served).is_some_and(|at| (WARM_FROM..WARM_BEFORE).contains(&at))
    {
        return;
    }
    watch.warming = true;
    let (user_id, stremio_id, group) = (
        watch.user_id,
        watch.stremio_id.clone(),
        watch.binge_group.clone(),
    );
    drop(watch);
    let state = state.clone();
    tokio::spawn(async move {
        let prewarm = warm_next(&state, user_id, &stremio_id, group.as_deref()).await;
        if let Some(mut watch) = state.stremio_watches.get_mut(&session_id) {
            watch.prewarm = prewarm;
        }
    });
}

/// Forget the watches of ended sessions.
pub(super) fn sweep(state: &AppState) {
    state
        .stremio_watches
        .retain(|session_id, _| state.playback_sessions.contains_key(session_id));
}

/// Where in the file a read started, as a share of its size.
fn read_from(served: &HeaderMap) -> Option<f64> {
    let range = served.get(header::CONTENT_RANGE)?.to_str().ok()?;
    let (span, total) = range.strip_prefix("bytes ")?.split_once('/')?;
    let start: u64 = span.split_once('-')?.0.parse().ok()?;
    let total: u64 = total.parse().ok()?;
    (total > 0).then(|| start as f64 / total as f64)
}

async fn warm_next(
    state: &AppState,
    user_id: Uuid,
    stremio_id: &str,
    group: Option<&str>,
) -> Option<Uuid> {
    let next = next_episode(state, stremio_id).await?;
    let options = search(state, user_id, "series", &next).await?;
    let episode = episode_of(Some("series"), Some(&next));
    remember_listing(state, episode, &options);
    let warmable = || options.iter().filter(|o| stream_prewarm::warmable(o));
    let option = warmable()
        .find(|o| Some(binge_group(o).as_str()) == group)
        .or_else(|| warmable().next())?;
    let prewarm = stream_prewarm::warm_release(
        state,
        user_id,
        format!("stremio:{next}"),
        serde_json::to_value(option).ok()?,
        resolve_body(
            option,
            episode,
            &media_of(state, Some("series"), Some(&next)).await,
        ),
        HELD_UNTOUCHED,
    )
    .await?;
    info!(%prewarm, next, option_id = %option.id, "stremio: warmed the next episode");
    Some(prewarm)
}

/// The Stremio id of the episode after `stremio_id` ("tt…:season:episode"), once it has aired.
async fn next_episode(state: &AppState, stremio_id: &str) -> Option<String> {
    let mut parts = stremio_id.splitn(3, ':');
    let imdb_id = parts.next()?;
    let season: u32 = parts.next()?.parse().ok()?;
    let episode: u32 = parts.next()?.parse().ok()?;

    if let (_, Some(episode_id)) = library_target(&state.pool, "series", stremio_id).await {
        let next_id =
            crate::repositories::tv_episodes::next_episode_to_preload(&state.pool, episode_id)
                .await
                .ok()??;
        let (season, episode): (String, String) = sqlx::query_as(
            "SELECT s.season_identifier, e.episode_identifier
             FROM tv_episodes e JOIN tv_seasons s ON s.id = e.season_id
             WHERE e.id = $1",
        )
        .bind(next_id)
        .fetch_optional(&state.pool)
        .await
        .ok()??;
        let (season, episode): (u32, u32) = (season.parse().ok()?, episode.parse().ok()?);
        return Some(format!("{imdb_id}:{season}:{episode}"));
    }

    let registry = VideoProviderRegistry::new(state.pool.clone());
    let (_, shows) = registry.find_by_imdb_id(imdb_id).await.ok()?;
    let tmdb_id = shows.first()?;
    let today = chrono::Utc::now().date_naive().to_string();
    for (season, after) in [(season, episode), (season + 1, 0)] {
        let Ok(details) = registry.get_season("tmdb", tmdb_id, season).await else {
            continue;
        };
        if let Some(next) = details
            .episodes
            .iter()
            .filter(|e| e.episode_number > after)
            .min_by_key(|e| e.episode_number)
        {
            let aired = next
                .air_date
                .as_deref()
                .is_some_and(|d| !d.is_empty() && d <= today.as_str());
            return aired.then(|| format!("{imdb_id}:{season}:{}", next.episode_number));
        }
    }
    None
}

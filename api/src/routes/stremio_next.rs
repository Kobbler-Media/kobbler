//! Stremio never reports progress to an addon, so how far its player reads into an episode's
//! file stands in for it: once it reads well into the file, the episode it plays next is
//! warmed for the play its autoplay will ask for.

use std::time::Duration;

use axum::http::{HeaderMap, header};
use tracing::info;
use uuid::Uuid;

use crate::AppState;
use crate::routes::admin::stream_prewarm;
use nats_jobs::StreamOption;

use crate::routes::stremio::{
    arrange, episode_of, library_target, remember_listing, resolve_body, search,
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
/// Stremio holds the next episode's listing for as long as the episode before it plays.
const LEAD_KEPT: Duration = Duration::from_secs(6 * 3600);

/// The stream a listing led with, which Stremio's autoplay will play.
pub struct Lead {
    option: StreamOption,
    listed_at: std::time::Instant,
}

pub struct Watch {
    user_id: Uuid,
    stremio_id: String,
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
            warming: false,
            prewarm: None,
        });
}

/// The watch of a session Stremio played before the API last started; a session no Stremio
/// series play reached is watched for nothing, so it is looked up once.
async fn rewatch(state: &AppState, session_id: Uuid) {
    let play = kobbler_db::repositories::stremio_plays::of_session(&state.pool, session_id)
        .await
        .ok()
        .flatten();
    let watch = match play {
        Some(p) => Watch {
            warming: episode_of(Some("series"), Some(&p.stremio_id)).is_none(),
            user_id: p.user_id,
            stremio_id: p.stremio_id,
            prewarm: None,
        },
        None => Watch {
            user_id: Uuid::nil(),
            stremio_id: String::new(),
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
    let (user_id, stremio_id) = (watch.user_id, watch.stremio_id.clone());
    drop(watch);
    let state = state.clone();
    tokio::spawn(async move {
        let prewarm = warm_next(&state, user_id, &stremio_id).await;
        if let Some(mut watch) = state.stremio_watches.get_mut(&session_id) {
            watch.prewarm = prewarm;
        }
    });
}

/// Note the stream a listing Stremio was sent leads with.
pub(super) fn listed(state: &AppState, user_id: Uuid, stremio_id: &str, options: &[StreamOption]) {
    if let Some(lead) = options.first() {
        state.stremio_leads.insert(
            (user_id, stremio_id.to_string()),
            Lead {
                option: lead.clone(),
                listed_at: std::time::Instant::now(),
            },
        );
    }
}

/// Forget the watches of ended sessions and listings Stremio no longer holds.
pub(super) fn sweep(state: &AppState) {
    state
        .stremio_watches
        .retain(|session_id, _| state.playback_sessions.contains_key(session_id));
    state
        .stremio_leads
        .retain(|_, lead| lead.listed_at.elapsed() < LEAD_KEPT);
}

/// Where in the file a read started, as a share of its size.
fn read_from(served: &HeaderMap) -> Option<f64> {
    let range = served.get(header::CONTENT_RANGE)?.to_str().ok()?;
    let (span, total) = range.strip_prefix("bytes ")?.split_once('/')?;
    let start: u64 = span.split_once('-')?.0.parse().ok()?;
    let total: u64 = total.parse().ok()?;
    (total > 0).then(|| start as f64 / total as f64)
}

async fn warm_next(state: &AppState, user_id: Uuid, stremio_id: &str) -> Option<Uuid> {
    let next = next_episode(state, stremio_id).await?;
    let episode = episode_of(Some("series"), Some(&next));
    let lead = state
        .stremio_leads
        .get(&(user_id, next.clone()))
        .map(|l| l.option.clone());
    // Stremio asks for the listing as the episode starts; without it (an API restart since,
    // say) the listing it was sent is rebuilt the same way.
    let lead = match lead {
        Some(lead) => lead,
        None => {
            let mut options = search(state, user_id, "series", &next).await?;
            arrange(state, user_id, "series", &next, &mut options).await;
            remember_listing(state, episode, &options);
            listed(state, user_id, &next, &options);
            options.into_iter().next()?
        }
    };
    if !stream_prewarm::warmable(&lead) {
        info!(next, option_id = %lead.id, "stremio: the next episode's lead needs a download, not warming");
        return None;
    }
    let option = &lead;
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
            kobbler_db::repositories::tv_episodes::next_episode_to_preload(&state.pool, episode_id)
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

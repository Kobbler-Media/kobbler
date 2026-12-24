//! Playing an IPTV channel live, and what the session is playing.

use axum::Json;
use axum::extract::State;
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use kobbler_app::playback::streaming::{AudioTrackResponse, audio_track_response};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::{iptv_providers, iptv_sources};
use kobbler_media::streaming::decision::{ClientCapabilities, PlaybackMethod};

use super::iptv::{AppError, EpgResponse, health_percent};
use super::iptv_now::{NowNext, now_and_next};

#[derive(Debug, Deserialize)]
pub struct CreateIptvSessionInput {
    pub channel_id: Uuid,
    pub source_id: Option<Uuid>,
    pub capabilities: Option<ClientCapabilities>,
}

#[derive(Serialize)]
struct SessionSource {
    id: Uuid,
    provider_name: Option<String>,
    name: Option<String>,
    quality: String,
    health_score: i32,
}

#[derive(Serialize)]
pub(super) struct IptvPlayback {
    pub session_id: String,
    pub method: PlaybackMethod,
    pub playlist_url: Option<String>,
    pub direct_url: Option<String>,
    pub duration_seconds: f64,
    pub subtitles: Vec<()>,
    pub audio_tracks: Vec<AudioTrackResponse>,
}

#[derive(Serialize)]
struct LiveSessionResponse {
    #[serde(flatten)]
    playback: IptvPlayback,
    /// Null once a sync has dropped the source a joined session is still playing.
    source: Option<SessionSource>,
    source_count: usize,
    has_catchup: bool,
    catchup_days: Option<i32>,
    now: Option<EpgResponse>,
    next: Option<EpgResponse>,
}

pub async fn create_iptv_session(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<CreateIptvSessionInput>,
) -> Result<impl IntoResponse, AppError> {
    let channel_id = input.channel_id;
    let result = kobbler_app::live_sessions::iptv::create_live_session(
        &state.pool,
        &state,
        channel_id,
        user.user_id,
        input.capabilities.unwrap_or_default(),
        input.source_id,
    )
    .await
    .map_err(|e| AppError::Internal(format!("Failed to create IPTV session: {e}")))?;

    let sources = iptv_sources::list_by_channel(&state.pool, channel_id).await?;
    let source_count = sources.len();
    let playing = sources.into_iter().find(|s| Some(s.id) == result.source_id);
    let source = match playing {
        Some(s) => Some(SessionSource {
            id: s.id,
            provider_name: iptv_providers::get_by_id(&state.pool, s.provider_id)
                .await?
                .map(|p| p.name),
            name: s.name,
            quality: s.quality,
            health_score: health_percent(s.health_score),
        }),
        None => None,
    };
    let catchup_days = iptv_sources::get_catchup_channels(&state.pool, &[channel_id])
        .await?
        .remove(&channel_id);
    let NowNext { now, next } = now_and_next(&state, &[channel_id])
        .await?
        .remove(&channel_id)
        .unwrap_or_default();

    Ok(Json(LiveSessionResponse {
        playback: IptvPlayback {
            session_id: result.session_id.to_string(),
            method: result.method,
            playlist_url: result.playlist_url,
            direct_url: result.direct_url,
            duration_seconds: 0.0,
            subtitles: vec![],
            audio_tracks: result
                .audio_tracks
                .iter()
                .map(|a| audio_track_response(a, a.is_default, &[]))
                .collect(),
        },
        source,
        source_count,
        has_catchup: catchup_days.is_some(),
        catchup_days,
        now,
        next,
    }))
}

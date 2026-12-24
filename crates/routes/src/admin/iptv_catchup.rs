//! Plays a past programme from a provider's archive.

use axum::Json;
use axum::extract::State;
use axum::response::IntoResponse;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::{iptv_epg, iptv_providers, iptv_sources};
use kobbler_livetv::iptv::timeshift::{self, Slot};
use kobbler_media::streaming::decision::PlaybackMethod;
use serde::Deserialize;
use time::OffsetDateTime;
use uuid::Uuid;

use super::iptv::{AppError, require_contributor};
use super::iptv_session::IptvPlayback;

#[derive(Debug, Deserialize)]
pub struct CatchupInput {
    pub channel_id: Uuid,
    pub epg_id: Uuid,
    /// The stream being watched: its archive is tried before the channel's others.
    pub source_id: Option<Uuid>,
}

pub async fn catchup(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<CatchupInput>,
) -> Result<impl IntoResponse, AppError> {
    require_contributor(&user)?;

    let now = OffsetDateTime::now_utc();
    let programme = iptv_epg::list_by_channel_time_range(
        &state.pool,
        input.channel_id,
        now - time::Duration::days(14),
        now,
    )
    .await?
    .into_iter()
    .find(|e| e.id == input.epg_id)
    .ok_or_else(|| AppError::NotFound("EPG entry not found".into()))?;
    let seconds = (programme.stop_time - programme.start_time).whole_seconds();
    let slot = Slot::new(programme.start_time, seconds);

    let mut sources = iptv_sources::list_by_channel(&state.pool, input.channel_id).await?;
    sources.retain(timeshift::has_archive);
    if sources.is_empty() {
        return Err(AppError::BadRequest(
            "No catchup-capable source for this channel".into(),
        ));
    }
    sources.sort_by_key(|s| Some(s.id) != input.source_id);

    let http = kobbler_core::http::new_client();
    for source in &sources {
        let Some(provider) = iptv_providers::get_by_id(&state.pool, source.provider_id).await?
        else {
            continue;
        };
        let found = timeshift::playable_url(
            &state.pool,
            &http,
            &provider,
            source.remote_stream_id,
            &slot,
        )
        .await;
        if let Some(url) = found {
            return Ok(Json(IptvPlayback {
                session_id: Uuid::now_v7().to_string(),
                method: PlaybackMethod::DirectPlay,
                playlist_url: None,
                direct_url: Some(url),
                duration_seconds: seconds as f64,
                subtitles: vec![],
                audio_tracks: vec![],
            }));
        }
        tracing::warn!(source = %source.id, "the provider's archive did not play");
    }
    Err(AppError::NotFound(
        "The provider hasn't kept this programme".into(),
    ))
}

//! What is on now and next, for any set of IPTV channels.

use axum::Json;
use axum::extract::{Query, State};
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use time::OffsetDateTime;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::{iptv_channels, iptv_epg, iptv_sources};

use super::iptv::{AppError, EpgResponse, channel_icon_url, epg_responses, parse_channel_ids};

#[derive(Default)]
pub(super) struct NowNext {
    pub now: Option<EpgResponse>,
    pub next: Option<EpgResponse>,
}

/// Channels with nothing listed are missing from the map.
pub(super) async fn now_and_next(
    state: &AppState,
    channel_ids: &[Uuid],
) -> Result<HashMap<Uuid, NowNext>, AppError> {
    let now = OffsetDateTime::now_utc();
    let rows = iptv_epg::now_and_next(&state.pool, channel_ids, now).await?;
    let mut by_channel: HashMap<Uuid, NowNext> = HashMap::new();
    for programme in epg_responses(state, rows).await? {
        let slot = by_channel.entry(programme.channel_id).or_default();
        if programme.start_time <= now {
            slot.now = Some(programme);
        } else {
            slot.next = Some(programme);
        }
    }
    Ok(by_channel)
}

#[derive(Debug, Deserialize)]
pub struct EpgNowParams {
    /// Comma-separated, answered in this order. Every enabled channel when left out.
    pub channel_ids: Option<String>,
}

#[derive(Serialize)]
struct NowChannel {
    id: Uuid,
    name: String,
    icon_url: Option<String>,
    category: Option<String>,
    has_catchup: bool,
    catchup_days: Option<i32>,
    source_count: i64,
}

#[derive(Serialize)]
struct NowItem {
    channel: NowChannel,
    current_program: Option<EpgResponse>,
    next_program: Option<EpgResponse>,
}

pub async fn get_epg_now(
    State(state): State<AppState>,
    _user: AuthUser,
    Query(params): Query<EpgNowParams>,
) -> Result<impl IntoResponse, AppError> {
    let channels: Vec<_> = match &params.channel_ids {
        Some(raw) => {
            let asked = parse_channel_ids(raw);
            let mut found: HashMap<Uuid, _> =
                iptv_channels::list_by_ids_with_source_counts(&state.pool, &asked)
                    .await?
                    .into_iter()
                    .map(|c| (c.id, c))
                    .collect();
            asked.iter().filter_map(|id| found.remove(id)).collect()
        }
        None => iptv_channels::list_with_source_counts(&state.pool)
            .await?
            .into_iter()
            .filter(|c| c.enabled)
            .collect(),
    };
    let ids: Vec<Uuid> = channels.iter().map(|c| c.id).collect();
    let catchup = iptv_sources::get_catchup_channels(&state.pool, &ids).await?;
    let mut listings = now_and_next(&state, &ids).await?;
    let items: Vec<NowItem> = channels
        .into_iter()
        .map(|c| {
            let NowNext { now, next } = listings.remove(&c.id).unwrap_or_default();
            let catchup_days = catchup.get(&c.id).copied();
            NowItem {
                channel: NowChannel {
                    id: c.id,
                    icon_url: channel_icon_url(c.id, c.icon_url.is_some()),
                    name: c.name,
                    category: c.category,
                    has_catchup: catchup_days.is_some(),
                    catchup_days,
                    source_count: c.source_count,
                },
                current_program: now,
                next_program: next,
            }
        })
        .collect();

    Ok(Json(json!({ "items": items })))
}

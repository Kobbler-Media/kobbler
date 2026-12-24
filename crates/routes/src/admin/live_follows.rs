//! Shows, teams and words a viewer follows, and where each is on next across the antenna
//! guide and IPTV.

use std::collections::HashSet;

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use serde_json::json;
use time::OffsetDateTime;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::programme_title::words;
use kobbler_db::repositories::iptv_epg::{self, UpcomingRow};
use kobbler_db::repositories::live_follows::{self, Follow};
use kobbler_db::repositories::{livetv_channels, livetv_guide};
use kobbler_livetv::iptv::events::Event;
use kobbler_metadata::programme_art::{ArtIndex, TintResponse};

use super::iptv::{AppError, channel_icon_url, shown_languages};
use super::iptv_shelves::{LoopedShow, ShelfChannel, follows_event, load_always_on, load_events};

const MAX_TERM: usize = 200;

pub async fn list_follows(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<impl IntoResponse, AppError> {
    let items = live_follows::list(&state.pool, user.user_id).await?;
    Ok(Json(json!({ "items": items })))
}

#[derive(Debug, Deserialize)]
pub struct FollowInput {
    term: String,
    #[serde(rename = "match")]
    match_mode: String,
}

pub async fn add_follow(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<FollowInput>,
) -> Result<impl IntoResponse, AppError> {
    let term = input.term.trim();
    if words(term).is_empty() || term.chars().count() > MAX_TERM {
        return Err(AppError::BadRequest(
            "term must have a word in it and be at most 200 characters".to_string(),
        ));
    }
    if !matches!(input.match_mode.as_str(), "title" | "contains") {
        return Err(AppError::BadRequest(
            "match must be 'title' or 'contains'".to_string(),
        ));
    }
    let follow = live_follows::add(&state.pool, user.user_id, term, &input.match_mode).await?;
    Ok(Json(follow))
}

pub async fn remove_follow(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    if !live_follows::remove(&state.pool, user.user_id, id).await? {
        return Err(AppError::NotFound("Follow not found".to_string()));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct AiringsQuery {
    hours: Option<i64>,
}

#[derive(Debug, Serialize)]
struct AiringChannel {
    id: Uuid,
    name: String,
    logo_url: Option<String>,
}

#[derive(Debug, Serialize)]
struct Airing {
    follow_id: Uuid,
    source: &'static str,
    title: String,
    subtitle: Option<String>,
    description: Option<String>,
    /// The two teams of an event, or empty.
    sides: Vec<String>,
    #[serde(with = "time::serde::rfc3339::option")]
    start_time: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    end_time: Option<OffsetDateTime>,
    live: bool,
    image_url: Option<String>,
    tint: Option<TintResponse>,
    channel: AiringChannel,
    /// Every IPTV channel carrying it, best source first.
    channels: Vec<ShelfChannel>,
    entry_id: Option<Uuid>,
}

pub async fn list_airings(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<AiringsQuery>,
) -> Result<impl IntoResponse, AppError> {
    let follows = live_follows::list(&state.pool, user.user_id).await?;
    if follows.is_empty() {
        return Ok(Json(json!({ "items": [] })));
    }
    let hours = q.hours.unwrap_or(48).clamp(1, 168);
    let now = OffsetDateTime::now_utc();
    let to = now + time::Duration::hours(hours);

    let mut airings = Vec::new();
    if user.require_contributor().is_ok() {
        airings.extend(on_antenna(&state, &follows, now, to).await?);
    }
    airings.extend(on_iptv(&state, &user, &follows, now, to, hours).await?);

    // Two follows can land on one airing ("moto2" and "moto3" on a shared session).
    let mut shown = HashSet::new();
    airings.retain(|a| shown.insert((a.channel.id, a.start_time)));

    let programmes = airings
        .iter()
        .map(|a| (a.title.as_str(), a.image_url.as_deref()))
        .collect();
    let index = ArtIndex::load(&state.pool, programmes).await?;
    for a in &mut airings {
        let art = index.of(&a.title, a.image_url.as_deref());
        a.image_url = art.image_url;
        a.tint = art.tint;
    }
    airings.sort_by(|a, b| b.live.cmp(&a.live).then(a.start_time.cmp(&b.start_time)));
    Ok(Json(json!({ "items": airings })))
}

async fn on_antenna(
    state: &AppState,
    follows: &[Follow],
    now: OffsetDateTime,
    to: OffsetDateTime,
) -> Result<Vec<Airing>, AppError> {
    let stacks = state.livetv.stacks.get(&state.pool).await?;
    let mut channels = livetv_channels::list_for_guide(&state.pool, None, true).await?;
    channels.retain(|c| !stacks.is_hidden(c.id));
    let ids: Vec<Uuid> = channels.iter().map(|c| c.id).collect();
    let entries = livetv_guide::list_window(&state.pool, now, to, Some(&ids), None, None).await?;
    let place = |id: Uuid| ids.iter().position(|c| *c == id);

    Ok(follows
        .iter()
        .filter_map(|follow| {
            let entry = entries
                .iter()
                .filter(|e| e.end_time > now && follow.matches(&e.title))
                .min_by_key(|e| (e.start_time.max(now), place(e.channel_id)))?;
            let channel = channels.iter().find(|c| c.id == entry.channel_id)?;
            Some(Airing {
                follow_id: follow.id,
                source: "tuner",
                title: entry.title.clone(),
                subtitle: entry.episode_title.clone(),
                description: entry.synopsis.clone(),
                sides: Vec::new(),
                start_time: Some(entry.start_time),
                end_time: Some(entry.end_time),
                live: entry.start_time <= now,
                image_url: entry.image_url.clone(),
                tint: None,
                channel: AiringChannel {
                    id: channel.id,
                    name: livetv_channels::display_name(
                        channel.display_name.as_deref(),
                        channel.scan_name.as_deref(),
                        channel.callsign.as_deref(),
                    ),
                    logo_url: channel.logo_url.clone(),
                },
                channels: Vec::new(),
                entry_id: Some(entry.id),
            })
        })
        .collect())
}

/// For each follow, the first of: a live event, a programme on now, the next event, a
/// channel that loops the show, the next programme.
async fn on_iptv(
    state: &AppState,
    user: &AuthUser,
    follows: &[Follow],
    now: OffsetDateTime,
    to: OffsetDateTime,
    hours: i64,
) -> Result<Vec<Airing>, AppError> {
    let languages = shown_languages(state, None).await;
    let patterns: Vec<String> = follows.iter().map(like_pattern).collect();
    let programmes = iptv_epg::upcoming_like(
        &state.pool,
        user.user_id,
        &patterns,
        now,
        to,
        languages.as_deref(),
    )
    .await?;
    let events = load_events(state, hours).await?;
    let loops = load_always_on(state).await?;

    Ok(follows
        .iter()
        .filter_map(|f| {
            let event = events.iter().find(|e| follows_event(f, e));
            let programme = programmes.iter().find(|p| f.matches(&p.title));
            let live_event = event.filter(|e| e.live);
            let live_programme = programme.filter(|p| p.start_time <= now);
            live_event
                .and_then(|e| event_airing(f, e))
                .or_else(|| live_programme.map(|p| programme_airing(f, p, now)))
                .or_else(|| event.and_then(|e| event_airing(f, e)))
                .or_else(|| {
                    loops
                        .iter()
                        .find(|s| f.matches(&s.title))
                        .and_then(|s| loop_airing(f, s))
                })
                .or_else(|| programme.map(|p| programme_airing(f, p, now)))
        })
        .collect())
}

/// Narrows the search in the database; `Follow::matches` decides.
fn like_pattern(follow: &Follow) -> String {
    let longest = follow
        .term
        .split(|c: char| !c.is_alphanumeric())
        .max_by_key(|run| run.chars().count())
        .unwrap_or_default();
    format!("%{longest}%")
}

fn event_airing(follow: &Follow, event: &Event<ShelfChannel>) -> Option<Airing> {
    let channel = event.channels.first()?;
    Some(Airing {
        follow_id: follow.id,
        source: "event",
        title: event.listing.title.clone(),
        subtitle: event.listing.competition.clone(),
        description: None,
        sides: event.listing.sides.iter().flatten().cloned().collect(),
        start_time: OffsetDateTime::from_unix_timestamp(event.listing.starts_at.timestamp()).ok(),
        end_time: None,
        live: event.live,
        image_url: None,
        tint: None,
        channel: AiringChannel {
            id: channel.id,
            name: channel.name.clone(),
            logo_url: None,
        },
        channels: event.channels.clone(),
        entry_id: None,
    })
}

fn programme_airing(follow: &Follow, p: &UpcomingRow, now: OffsetDateTime) -> Airing {
    Airing {
        follow_id: follow.id,
        source: "iptv",
        title: p.title.clone(),
        subtitle: None,
        description: p.description.clone(),
        sides: Vec::new(),
        start_time: Some(p.start_time),
        end_time: Some(p.stop_time),
        live: p.start_time <= now,
        image_url: None,
        tint: None,
        channel: AiringChannel {
            id: p.channel_id,
            name: p.channel_name.clone(),
            logo_url: channel_icon_url(p.channel_id, p.has_icon),
        },
        channels: vec![ShelfChannel {
            id: p.channel_id,
            name: p.channel_name.clone(),
        }],
        entry_id: Some(p.id),
    }
}

fn loop_airing(follow: &Follow, show: &LoopedShow) -> Option<Airing> {
    let channel = show.channels.first()?;
    Some(Airing {
        follow_id: follow.id,
        source: "always_on",
        title: show.title.clone(),
        subtitle: None,
        description: None,
        sides: Vec::new(),
        start_time: None,
        end_time: None,
        live: true,
        image_url: None,
        tint: None,
        channel: AiringChannel {
            id: channel.id,
            name: channel.name.clone(),
            logo_url: None,
        },
        channels: show.channels.clone(),
        entry_id: None,
    })
}

//! IPTV channels that are really something else: one-off events, and shows on a loop.

use std::cmp::Ordering;
use std::collections::HashMap;

use axum::Json;
use axum::extract::{Query, State};
use axum::response::IntoResponse;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::programme_title::{key, words};
use kobbler_db::repositories::iptv_channels::{self, NamedChannel};
use kobbler_db::repositories::live_follows::{self, Follow};
use kobbler_livetv::iptv::events::{self, Event};
use kobbler_livetv::iptv::kind::{self, ChannelKind};
use kobbler_metadata::programme_art::{Art, ArtIndex, TintResponse, TmdbRef};

use super::iptv::{AppError, shown_languages};

#[derive(Debug, Clone, Serialize)]
pub struct ShelfChannel {
    pub id: Uuid,
    pub name: String,
}

impl From<NamedChannel> for ShelfChannel {
    fn from(c: NamedChannel) -> Self {
        Self {
            id: c.id,
            name: c.name,
        }
    }
}

pub(crate) fn follows_event(follow: &Follow, event: &Event<ShelfChannel>) -> bool {
    let listing = &event.listing;
    follow.matches(&listing.title)
        || listing.sides.iter().flatten().any(|s| follow.matches(s))
        || listing
            .competition
            .as_deref()
            .is_some_and(|c| follow.matches(c))
}

pub(crate) async fn load_events(
    state: &AppState,
    hours: i64,
) -> Result<Vec<Event<ShelfChannel>>, AppError> {
    let languages = shown_languages(state, None).await;
    let channels = iptv_channels::list_of_kind(
        &state.pool,
        ChannelKind::Event.as_str(),
        languages.as_deref(),
    )
    .await?;
    let now = Utc::now();
    let listings = channels
        .into_iter()
        .filter_map(|c| Some((events::parse(&c.name, now)?, c.into())));
    Ok(events::merge(listings, now, now + Duration::hours(hours)))
}

#[derive(Debug, Deserialize)]
pub struct EventsQuery {
    hours: Option<i64>,
}

#[derive(Debug, Serialize)]
struct EventResponse {
    key: String,
    title: String,
    sides: Vec<String>,
    competition: Option<String>,
    starts_at: String,
    live: bool,
    followed: bool,
    channels: Vec<ShelfChannel>,
}

pub async fn list_events(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<EventsQuery>,
) -> Result<impl IntoResponse, AppError> {
    let follows = live_follows::list(&state.pool, user.user_id).await?;
    let events: Vec<EventResponse> = load_events(&state, q.hours.unwrap_or(30).clamp(1, 168))
        .await?
        .into_iter()
        .map(|e| EventResponse {
            followed: follows.iter().any(|f| follows_event(f, &e)),
            key: e.key,
            title: e.listing.title,
            sides: e.listing.sides.into_iter().flatten().collect(),
            competition: e.listing.competition,
            starts_at: e.listing.starts_at.to_rfc3339(),
            live: e.live,
            channels: e.channels,
        })
        .collect();
    Ok(Json(json!({ "events": events })))
}

pub(crate) struct LoopedShow {
    pub title: String,
    pub art: Art,
    pub channels: Vec<ShelfChannel>,
}

/// One item per show however many channels loop it: those with art first, best known first.
pub(crate) async fn load_always_on(state: &AppState) -> Result<Vec<LoopedShow>, AppError> {
    let languages = shown_languages(state, None).await;
    let channels = iptv_channels::list_of_kind(
        &state.pool,
        ChannelKind::AlwaysOn.as_str(),
        languages.as_deref(),
    )
    .await?;
    let mut by_title: HashMap<String, (String, Vec<ShelfChannel>)> = HashMap::new();
    for c in channels {
        let Some(title) = kind::always_on_title(&c.name).map(events::tidy) else {
            continue;
        };
        by_title
            .entry(key(&title))
            .or_insert_with(|| (title, Vec::new()))
            .1
            .push(c.into());
    }
    let titles = by_title
        .values()
        .map(|(title, _)| (title.as_str(), None))
        .collect();
    let index = ArtIndex::load(&state.pool, titles).await?;
    let mut shows: Vec<LoopedShow> = by_title
        .into_values()
        .map(|(title, channels)| {
            let mut art = index.of(&title, None);
            LoopedShow {
                title: art.title.take().unwrap_or(title),
                art,
                channels,
            }
        })
        .collect();
    shows.sort_by(|a, b| {
        let pictured = |s: &LoopedShow| s.art.image_url.is_some() || s.art.poster_url.is_some();
        pictured(b)
            .cmp(&pictured(a))
            .then_with(|| {
                b.art
                    .popularity
                    .partial_cmp(&a.art.popularity)
                    .unwrap_or(Ordering::Equal)
            })
            .then_with(|| a.title.cmp(&b.title))
    });
    Ok(shows)
}

#[derive(Debug, Deserialize)]
pub struct AlwaysOnQuery {
    search: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
}

#[derive(Debug, Serialize)]
struct AlwaysOnResponse {
    title: String,
    tmdb: Option<TmdbRef>,
    image_url: Option<String>,
    poster_url: Option<String>,
    tint: Option<TintResponse>,
    followed: bool,
    channels: Vec<ShelfChannel>,
}

pub async fn list_always_on(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<AlwaysOnQuery>,
) -> Result<impl IntoResponse, AppError> {
    let follows = live_follows::list(&state.pool, user.user_id).await?;
    let search = words(q.search.as_deref().unwrap_or_default());
    let mut shows = load_always_on(&state).await?;
    shows.retain(|s| words(&s.title).contains(&search));
    let total = shows.len();
    let items: Vec<AlwaysOnResponse> = shows
        .into_iter()
        .skip(q.offset.unwrap_or(0))
        .take(q.limit.unwrap_or(60).min(500))
        .map(|s| AlwaysOnResponse {
            followed: follows.iter().any(|f| f.matches(&s.title)),
            title: s.title,
            tmdb: s.art.tmdb,
            image_url: s.art.image_url,
            poster_url: s.art.poster_url,
            tint: s.art.tint,
            channels: s.channels,
        })
        .collect();
    Ok(Json(json!({ "items": items, "total": total })))
}

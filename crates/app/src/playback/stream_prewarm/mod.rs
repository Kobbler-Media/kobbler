//! Instant Stream: a debrid session warmed before anyone presses Play — searched,
//! resolved at kobload's `warm` priority, probed and holding the first few MB — that the
//! player claims instead of walking the options itself.

mod restore;
mod store;
mod tried;

pub use restore::resume_interrupted;
pub use store::PrewarmStore;
pub use tried::TriedReleases;

use std::time::{Duration, Instant};

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
use uuid::Uuid;

use crate::download_ahead;
use crate::playback::debrid_open::{OpenMode, WarmGate, live_response, probe_json, upgrade};
use crate::playback::debrid_stream::{AutoCreateMedia, StreamResolveBody, kids_may_resolve};
use crate::playback::progressive::DownloadTarget;
use crate::playback::stream_search_request::SearchTarget;
use crate::playback::streaming::{Delivery, progressive_url};
use crate::playback::{cache_download, debrid_open, stream_local, stream_search_request};
use crate::request_auth::PlaybackAuth;
use crate::state::AppState;
use kobbler_acquire::kobload::build_kobload_client;
use kobbler_media::streaming::decision::ClientCapabilities;
use store::{PER_USER, Phase, Prewarm, SAME_PREWARM_FOR, UNTOUCHED_FOR};

#[derive(Debug, Deserialize)]
pub struct PrewarmBody {
    pub media_type: String,
    #[serde(default)]
    pub media_id: Option<Uuid>,
    #[serde(default)]
    pub auto_create: Option<AutoCreateMedia>,
    #[serde(default)]
    pub season: Option<u32>,
    #[serde(default)]
    pub episode: Option<u32>,
    #[serde(default)]
    pub capabilities: Option<ClientCapabilities>,
    #[serde(default)]
    pub start_time: Option<f64>,
    #[serde(default)]
    pub estimated_duration: Option<f64>,
    #[serde(default)]
    pub preferred_audio_language: Option<String>,
    #[serde(default)]
    pub preferred_audio_title: Option<String>,
    #[serde(default)]
    pub delivery: Delivery,
}

/// What to search for, the key a repeat call for the same title finds it under, and the
/// resolve body any picked option is completed into.
struct Title {
    target: SearchTarget,
    key: String,
    template: StreamResolveBody,
}

impl PrewarmBody {
    /// Clients send a Discover episode's numbers both at the top level and inside
    /// `auto_create`; the top level wins and both end up the same.
    fn title(self) -> Result<Title, Response> {
        let library_id = self.media_id.filter(|id| !id.is_nil());
        let season = self
            .season
            .or(self.auto_create.as_ref().and_then(|a| a.season_number));
        let episode = self
            .episode
            .or(self.auto_create.as_ref().and_then(|a| a.episode_number));
        let mut auto_create = self.auto_create;
        if let Some(ac) = auto_create.as_mut() {
            ac.season_number = season;
            ac.episode_number = episode;
        }
        let (target, key) = match (self.media_type.as_str(), library_id, &auto_create) {
            ("movie", Some(id), _) => (SearchTarget::Movie(id), format!("movie:{id}")),
            ("episode", Some(id), _) => (SearchTarget::Episode(id), format!("episode:{id}")),
            (media_type, None, Some(ac)) => {
                let ids = ac.identifiers.clone().unwrap_or(Value::Null);
                let id_text = |k: &str| {
                    ids.get(k).and_then(|v| {
                        v.as_str()
                            .map(String::from)
                            .or_else(|| v.as_i64().map(|n| n.to_string()))
                    })
                };
                let kind = if matches!(media_type, "tv" | "episode") {
                    "tv"
                } else {
                    "movie"
                };
                let tmdb_id = id_text("tmdb_id");
                let imdb_id = id_text("imdb_id");
                let who = tmdb_id
                    .clone()
                    .or_else(|| imdb_id.clone())
                    .unwrap_or_else(|| ac.title.to_lowercase());
                let key = format!(
                    "discover:{kind}:{who}:{}:{}",
                    season.map(|s| s.to_string()).unwrap_or_default(),
                    episode.map(|e| e.to_string()).unwrap_or_default()
                );
                (
                    SearchTarget::Discover {
                        media_type: kind.to_string(),
                        title: ac.title.clone(),
                        year: ac.year,
                        imdb_id,
                        tmdb_id,
                        season,
                        episode,
                    },
                    key,
                )
            }
            _ => {
                return Err((
                    StatusCode::BAD_REQUEST,
                    Json(json!({"error": "media_id (movie or episode) or auto_create required"})),
                )
                    .into_response());
            }
        };
        let template = StreamResolveBody {
            debrid_provider_id: Uuid::nil(),
            release_key: None,
            magnet_url: None,
            nzb_ref: None,
            file_id: None,
            media_type: self.media_type,
            media_id: library_id,
            release_title: String::new(),
            debrid_provider: String::new(),
            quality: None,
            start_time: self.start_time,
            capabilities: self.capabilities,
            estimated_duration: self.estimated_duration,
            auto_create,
            preferred_audio_language: self.preferred_audio_language,
            preferred_audio_title: self.preferred_audio_title,
            delivery: self.delivery,
            episode: None,
            resolved: None,
        };
        Ok(Title {
            target,
            key,
            template,
        })
    }
}

/// POST /api/v1/admin/stream/prewarm
pub async fn prewarm(
    State(state): State<AppState>,
    auth: PlaybackAuth,
    Json(body): Json<PrewarmBody>,
) -> Response {
    let title = match body.title() {
        Ok(t) => t,
        Err(resp) => return resp,
    };
    let lock = state.stream_prewarms.title_lock(auth.user_id, &title.key);
    let _guard = lock.lock().await;

    restore::reopen_title(&state, auth.user_id, &title.key).await;
    if let Some(existing) = state.stream_prewarms.for_title(auth.user_id, &title.key) {
        if reusable(&state, &existing) {
            keep_warm(&state, existing.id);
            return warm_reply(&state, &existing);
        }
        end(&state, existing.id, Phase::Released).await;
    }

    let Some((option, resolve_body)) =
        pick(&state, auth.user_id, &title, &mut TriedReleases::default()).await
    else {
        return StatusCode::NO_CONTENT.into_response();
    };
    if auth.is_kids && !kids_may_resolve(&state.pool, &resolve_body).await {
        return (StatusCode::NOT_FOUND, "not available on a Kids profile").into_response();
    }
    match open_warm(
        &state,
        Opening::new(auth.user_id, title.key, option, resolve_body, UNTOUCHED_FOR),
    )
    .await
    {
        Some(prewarm) => warm_reply(&state, &prewarm),
        None => StatusCode::NO_CONTENT.into_response(),
    }
}

/// The viewer's live prewarm of `title`, or a new one of `body` kept while touched
/// within `untouched_for`.
pub async fn warm_release(
    state: &AppState,
    user_id: Uuid,
    title: String,
    option: Value,
    body: StreamResolveBody,
    untouched_for: Duration,
) -> Option<Uuid> {
    let lock = state.stream_prewarms.title_lock(user_id, &title);
    let _guard = lock.lock().await;
    restore::reopen_title(state, user_id, &title).await;
    if let Some(existing) = state.stream_prewarms.for_title(user_id, &title)
        && reusable(state, &existing)
    {
        keep_warm(state, existing.id);
        return Some(existing.id);
    }
    open_warm(
        state,
        Opening::new(user_id, title, option, body, untouched_for),
    )
    .await
    .map(|p| p.id)
}

struct Opening {
    id: Uuid,
    user_id: Uuid,
    title: String,
    option: Value,
    body: StreamResolveBody,
    untouched_for: Duration,
    created_at: Instant,
}

impl Opening {
    fn new(
        user_id: Uuid,
        title: String,
        option: Value,
        body: StreamResolveBody,
        untouched_for: Duration,
    ) -> Self {
        Self {
            id: Uuid::now_v7(),
            user_id,
            title,
            option,
            body,
            untouched_for,
            created_at: Instant::now(),
        }
    }
}

async fn open_warm(state: &AppState, opening: Opening) -> Option<Prewarm> {
    let Opening {
        id,
        user_id,
        title,
        option,
        body: mut resolve_body,
        untouched_for,
        created_at,
    } = opening;
    if let Err(resp) =
        debrid_open::pin_file(state, &mut resolve_body, nats_jobs::StreamPriority::Warm).await
    {
        info!(status = %resp.status(), title = %title, "prewarm resolve did not name a file");
        return None;
    }
    let release_key =
        debrid_open::release_key(resolve_body.release_key.as_deref(), resolve_body.file_id);
    // One download per release file: a release already playing, or warming for someone
    // else, is left to the normal walk.
    if let Some(key) = &release_key
        && (state.debrid_session_index.contains_key(key)
            || state.downloads_ahead.contains(key)
            || state.stream_prewarms.warm_for_release(key).is_some())
    {
        return None;
    }

    let warm = state.stream_prewarms.warm_for_user(user_id);
    for oldest in warm.iter().take((warm.len() + 1).saturating_sub(PER_USER)) {
        end(state, oldest.id, Phase::Released).await;
    }

    let gate = WarmGate::default();
    let opened = match debrid_open::open(
        state,
        user_id,
        &resolve_body,
        OpenMode::Warm(gate.clone()),
    )
    .await
    {
        Ok(o) => o,
        Err(resp) => {
            info!(status = %resp.status(), title = %title, "prewarm resolve did not produce a session");
            return None;
        }
    };
    let now = Instant::now();
    // An NZB's key is only known once kobload has resolved it.
    let release_key =
        debrid_open::release_key(opened.row.release_key.as_deref(), opened.row.file_id)
            .or(release_key);
    let prewarm = Prewarm {
        id,
        user_id,
        title,
        session_id: opened.session_id,
        release_key,
        option,
        body: resolve_body,
        opened: opened.response,
        row: opened.row,
        remainder: opened.remainder,
        gate,
        created_at,
        touched_at: now,
        touch_saved_at: now,
        untouched_for,
        ended_at: None,
        phase: Phase::Warm,
    };
    info!(prewarm_id = %prewarm.id, session_id = %prewarm.session_id, title = %prewarm.title, "prewarmed stream");
    state.stream_prewarms.insert(prewarm.clone());
    restore::save(state, &prewarm).await;
    Some(prewarm)
}

/// Hold a warm prewarm and its session a while longer.
pub fn keep_warm(state: &AppState, id: Uuid) {
    let Some(prewarm) = state.stream_prewarms.get(id).filter(Prewarm::is_warm) else {
        return;
    };
    touch_prewarm(state, id);
    touch_session(state, prewarm.session_id);
}

fn reusable(state: &AppState, prewarm: &Prewarm) -> bool {
    prewarm.is_warm()
        && !prewarm.untouched_too_long()
        && prewarm.created_at.elapsed() < SAME_PREWARM_FOR
        && state
            .playback_sessions
            .get(&prewarm.session_id)
            .is_some_and(|s| s.error.is_none())
}

fn touch_prewarm(state: &AppState, id: Uuid) {
    if state.stream_prewarms.touch(id) {
        restore::save_touch(state, id);
    }
}

fn touch_session(state: &AppState, session_id: Uuid) {
    if let Some(mut s) = state.playback_sessions.get_mut(&session_id) {
        s.touch();
    }
}

/// `ready` once the probe has landed and the head is on disk.
fn warm_reply(state: &AppState, prewarm: &Prewarm) -> Response {
    let ready = state
        .playback_sessions
        .get(&prewarm.session_id)
        .is_some_and(|s| {
            let probed = !s.file_path.as_os_str().is_empty();
            let headed = s.download.as_ref().is_none_or(|m| {
                m.is_complete()
                    || m.downloaded() >= debrid_open::WARM_HEAD_BYTES.min(m.total().max(1))
            });
            probed && headed && s.error.is_none()
        });
    Json(json!({
        "state": if ready { "ready" } else { "warming" },
        "prewarm_id": prewarm.id,
        "option": prewarm.option,
    }))
    .into_response()
}

/// The release a prewarm of the episode or film would pick, passing over those already tried.
pub async fn pick_release(
    state: &AppState,
    user_id: Uuid,
    wanted: download_ahead::Title,
    tried: &mut TriedReleases,
) -> Option<StreamResolveBody> {
    let title = PrewarmBody {
        media_type: wanted.media_type().to_string(),
        media_id: Some(wanted.id()),
        auto_create: None,
        season: None,
        episode: None,
        capabilities: None,
        start_time: None,
        estimated_duration: None,
        preferred_audio_language: None,
        preferred_audio_title: None,
        delivery: Delivery::Hls,
    }
    .title()
    .ok()?;
    pick(state, user_id, &title, tried)
        .await
        .map(|(_, body)| body)
}

/// The top pick kobload offers that is cached and has not failed, as kobload sent it and
/// as a resolve body.
async fn pick(
    state: &AppState,
    user_id: Uuid,
    title: &Title,
    tried: &mut TriedReleases,
) -> Option<(Value, StreamResolveBody)> {
    if let Some(media_id) = title.template.media_id
        && let Ok(Some(raw)) =
            stream_local::local_option(state, &title.template.media_type, media_id).await
        && let Some(picked) = pickable(title, &raw).filter(|(_, body)| !tried.holds(body))
    {
        return Some(picked);
    }
    let prepared = stream_search_request::prepare(
        state,
        user_id,
        &title.target,
        title.template.preferred_audio_language.as_deref(),
    )
    .await
    .ok()?;
    let runtime = state.runtime_config.get().await;
    let client = build_kobload_client(&runtime).ok()?;
    let value = client
        .stream_search_value(&prepared.request)
        .await
        .map_err(|e| warn!(error = %e, "prewarm search failed"))
        .ok()?;
    let (option, mut body) = next_pick(title, value["options"].as_array()?, tried)?;
    debrid_open::name_release(state, &mut body).await;
    Some((option, body))
}

fn next_pick(
    title: &Title,
    options: &[Value],
    tried: &mut TriedReleases,
) -> Option<(Value, StreamResolveBody)> {
    let picks: Vec<_> = options
        .iter()
        .filter_map(|raw| pickable(title, raw))
        .collect();
    tried.link(picks.iter().map(|(_, body)| body));
    // kobload grabs a never-imported NZB warm only for its search's first pickable option.
    // While a refused release still holds that place, such an NZB would only be refused.
    let may_grab = picks.first().is_some_and(|(_, body)| !tried.holds(body));
    picks.into_iter().find(|(_, body)| {
        !tried.holds(body) && (may_grab || body.nzb_ref.is_none() || body.release_key.is_some())
    })
}

/// Cached or about to be, and never failed for this viewer.
pub fn warmable(option: &nats_jobs::StreamOption) -> bool {
    let available = option.cached
        || matches!(
            option.availability,
            Some(nats_jobs::StreamAvailability::Ready | nats_jobs::StreamAvailability::Likely)
        );
    available && option.playback != Some(nats_jobs::StreamPlayback::Failed)
}

fn pickable(title: &Title, raw: &Value) -> Option<(Value, StreamResolveBody)> {
    let option: nats_jobs::StreamOption = serde_json::from_value(raw.clone()).ok()?;
    warmable(&option).then(|| {
        let mut body = title.template.clone();
        body.apply_option(&option);
        (raw.clone(), body)
    })
}

/// End a warm prewarm and its session. The cache file stays for whoever plays it next.
async fn end(state: &AppState, id: Uuid, phase: Phase) {
    let Some(prewarm) = state.stream_prewarms.get(id) else {
        return;
    };
    if !state.stream_prewarms.finish(id, phase) {
        return;
    }
    restore::forget(state, id).await;
    prewarm.gate.released.cancel();
    crate::playback::streaming::end_session(state, prewarm.session_id).await;
    info!(prewarm_id = %id, session_id = %prewarm.session_id, "prewarm ended");
}

/// Expire every prewarm nobody touched in time, and forget long-ended ones.
pub async fn sweep(state: &AppState) {
    for id in state.stream_prewarms.untouched() {
        end(state, id, Phase::Expired).await;
    }
    state.stream_prewarms.forget_old();
}

async fn owned(state: &AppState, auth: &PlaybackAuth, id: Uuid) -> Option<Prewarm> {
    restore::reopen(state, id).await;
    state
        .stream_prewarms
        .get(id)
        .filter(|p| p.user_id == auth.user_id)
}

fn gone(phase: &Phase) -> Option<Response> {
    match phase {
        Phase::Expired => Some((StatusCode::GONE, "prewarm expired").into_response()),
        Phase::Released => Some((StatusCode::NOT_FOUND, "prewarm released").into_response()),
        _ => None,
    }
}

/// POST /api/v1/admin/stream/prewarm/{id}/claim
pub async fn claim(
    State(state): State<AppState>,
    auth: PlaybackAuth,
    Path(id): Path<Uuid>,
) -> Response {
    let Some(prewarm) = owned(&state, &auth, id).await else {
        return (StatusCode::NOT_FOUND, "prewarm not found").into_response();
    };
    if prewarm.untouched_too_long() {
        end(&state, id, Phase::Expired).await;
        return (StatusCode::GONE, "prewarm expired").into_response();
    }
    let delivery = prewarm.body.delivery;
    claim_prewarm(&state, prewarm, delivery).await
}

async fn claim_prewarm(state: &AppState, prewarm: Prewarm, delivery: Delivery) -> Response {
    if let Some(resp) = gone(&prewarm.phase) {
        return resp;
    }
    if let Phase::Claimed(response) = &prewarm.phase {
        let mut response = response.as_ref().clone();
        response.progressive_url = progressive_url(prewarm.session_id, response.method, delivery);
        return Json(response).into_response();
    }
    let failed = match state.playback_sessions.get(&prewarm.session_id) {
        None => {
            end(state, prewarm.id, Phase::Expired).await;
            return (StatusCode::GONE, "prewarm expired").into_response();
        }
        Some(s) => s.error.is_some(),
    };
    if failed {
        end(state, prewarm.id, Phase::Released).await;
        return (
            StatusCode::CONFLICT,
            Json(json!({"error": "the prewarmed stream failed"})),
        )
            .into_response();
    }

    let committed = match prewarm.row.commit(state, &prewarm.body).await {
        Ok(c) => c,
        Err(resp) => return resp,
    };
    let session_id = prewarm.session_id;
    if let Some(mut session) = state.playback_sessions.get_mut(&session_id) {
        session.audio_loudness = committed.audio_loudness.clone();
    }
    // The probe may have landed before the row existed; its own write then went nowhere.
    let probe = state
        .playback_sessions
        .get(&session_id)
        .filter(|s| !s.file_path.as_os_str().is_empty())
        .map(|s| (probe_json(&s), s.chapters.clone()));
    if let Some((probe, chapters)) = probe {
        let _ = sqlx::query(
            "UPDATE debrid_stream_sessions SET probe_data = $1, updated_at = NOW() WHERE id = $2",
        )
        .bind(probe)
        .bind(session_id)
        .execute(&state.pool)
        .await;
        let _ = kobbler_db::repositories::debrid_files::record_session_chapters(
            &state.pool,
            session_id,
            &chapters,
        )
        .await;
    }
    if let Some(key) = &prewarm.release_key {
        state.debrid_session_index.insert(key.clone(), session_id);
    }
    resume_download(state, &prewarm);
    prewarm.gate.claimed.cancel();

    let mut base = prewarm.opened.clone();
    base.media_id = Some(committed.media_id.to_string());
    base.media_type = Some(committed.media_type);
    base.skip_segments = committed.skip_segments;
    base.picture = committed.picture;
    let mut response = live_response(state, session_id, Some(&base), delivery).unwrap_or(base);
    response.progressive_url = progressive_url(session_id, response.method, delivery);
    state
        .stream_prewarms
        .finish(prewarm.id, Phase::Claimed(Box::new(response.clone())));
    restore::forget(state, prewarm.id).await;
    touch_session(state, session_id);
    info!(prewarm_id = %prewarm.id, %session_id, "prewarm claimed");
    Json(response).into_response()
}

fn resume_download(state: &AppState, prewarm: &Prewarm) {
    let Some(target) = prewarm.remainder.clone() else {
        return;
    };
    let Some(mut session) = state.playback_sessions.get_mut(&prewarm.session_id) else {
        return;
    };
    let Some(meter) = session.download.clone() else {
        return;
    };
    if meter.is_complete() {
        return;
    }
    if let Some(old) = &session.download_cancel {
        old.cancel();
    }
    let cancel = CancellationToken::new();
    session.download_cancel = Some(cancel.clone());
    drop(session);
    let state = state.clone();
    let mut body = prewarm.body.clone();
    body.release_key = prewarm.row.release_key.clone();
    body.file_id = prewarm.row.file_id;
    let session_id = prewarm.session_id;
    tokio::spawn(async move {
        let (target, writer_done) = for_viewer(&state, &body, session_id, target).await;
        cache_download::for_session(&state, target, cancel, meter).await;
        writer_done.cancel();
    });
}

/// A warm resolve's cache URL serves below library downloads; the viewer's rest of the file is
/// fetched through a URL resolved for them. Until kobload gives one the warm URL still serves,
/// and the returned token ends the retry when the download does.
async fn for_viewer(
    state: &AppState,
    body: &StreamResolveBody,
    session_id: Uuid,
    mut target: DownloadTarget,
) -> (DownloadTarget, CancellationToken) {
    let writer_done = CancellationToken::new();
    let lane = target.lane.clone();
    if let Some(url) = upgrade::viewer_url(state, body, session_id, &lane, None).await {
        lane.upgrade(url.clone());
        target.url = url;
        return (target, writer_done);
    }
    if !lane.needs_upgrade() {
        lane.promote();
        return (target, writer_done);
    }
    info!(%session_id, "kept the warm URLs for the claimed download, retrying");
    tokio::spawn(upgrade::keep_trying(
        upgrade::Upgrade {
            state: state.clone(),
            body: body.clone(),
            writer: session_id,
            viewer: session_id,
            lane: target.lane.clone(),
            writer_done: writer_done.clone(),
        },
        None,
    ));
    (target, writer_done)
}

/// A resolve of a release this viewer has warm claims that prewarm instead of opening a
/// second session; one warming for another viewer is let go so only one download writes
/// the file.
pub async fn claim_for_resolve(
    state: &AppState,
    user_id: Uuid,
    body: &StreamResolveBody,
) -> Option<Response> {
    let key = debrid_open::release_key(body.release_key.as_deref(), body.file_id)?;
    restore::reopen_release(state, &key).await;
    let prewarm = state.stream_prewarms.warm_for_release(&key)?;
    if prewarm.user_id != user_id {
        end(state, prewarm.id, Phase::Released).await;
        return None;
    }
    Some(claim_prewarm(state, prewarm, body.delivery).await)
}

/// POST /api/v1/admin/stream/prewarm/{id}/touch
pub async fn touch(
    State(state): State<AppState>,
    auth: PlaybackAuth,
    Path(id): Path<Uuid>,
) -> Response {
    let Some(prewarm) = owned(&state, &auth, id).await else {
        return (StatusCode::NOT_FOUND, "prewarm not found").into_response();
    };
    if prewarm.untouched_too_long() {
        end(&state, id, Phase::Expired).await;
        return (StatusCode::GONE, "prewarm expired").into_response();
    }
    if let Some(resp) = gone(&prewarm.phase) {
        return resp;
    }
    touch_prewarm(&state, id);
    touch_session(&state, prewarm.session_id);
    StatusCode::NO_CONTENT.into_response()
}

/// DELETE /api/v1/admin/stream/prewarm/{id}
pub async fn release(
    State(state): State<AppState>,
    auth: PlaybackAuth,
    Path(id): Path<Uuid>,
) -> Response {
    if owned(&state, &auth, id).await.is_none() {
        return (StatusCode::NOT_FOUND, "prewarm not found").into_response();
    }
    end(&state, id, Phase::Released).await;
    StatusCode::NO_CONTENT.into_response()
}

//! Stremio addon endpoints.
//!
//! Implements the Stremio addon protocol with API key auth embedded in the URL path.
//! Routes: manifest, stream search, and play (resolve + redirect).

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Redirect},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tracing::{error, info, warn};
use uuid::Uuid;

use nats_jobs::StreamOption;

use crate::AppState;
use crate::routes::helpers::build_kobload_client;
use crate::routes::stremio_listing::{self, StremioStreamResponse};
use crate::routes::stremio_media::{StremioMedia, media_of};
use crate::routes::stremio_next;

/// Per-phase wall-clock timings for a single Stremio stream request so we can
/// see kobbler-side overhead vs the kobload round-trip at a glance.
#[derive(Debug, Default)]
struct StremioStreamTimings {
    auth_ms: u64,
    build_search_ms: u64,
    kobload_call_ms: u64,
    preferred_lookup_ms: u64,
    assemble_ms: u64,
    total_ms: u64,
}

impl StremioStreamTimings {
    fn log_summary(&self, stream_count: usize) {
        info!(
            stream_count,
            total_ms = self.total_ms,
            auth_ms = self.auth_ms,
            build_search_ms = self.build_search_ms,
            kobload_call_ms = self.kobload_call_ms,
            preferred_lookup_ms = self.preferred_lookup_ms,
            assemble_ms = self.assemble_ms,
            "Stremio stream request complete"
        );
    }
}

// =============================================================================
// Stremio Play Cache
// =============================================================================

const STREMIO_CACHE_TTL: std::time::Duration = std::time::Duration::from_secs(3600);

/// An option id names a whole pack, so a play is cached per episode of it.
pub type PlayKey = (String, Option<(i32, i32)>);

fn play_key(option_id: &str, episode: Option<nats_jobs::StreamEpisode>) -> PlayKey {
    (
        option_id.to_string(),
        episode.map(|e| (e.season, e.episode)),
    )
}

pub struct CachedStremioRedirect {
    pub session_id: Uuid,
    pub redirect_url: String,
    pub last_accessed_at: std::time::Instant,
    pub option: StreamOption,
    pub fallbacks: Vec<StreamOption>,
}

/// A live session a play of the option goes to.
struct Hit {
    session_id: Uuid,
    url: String,
}

fn check_stremio_cache(state: &AppState, key: &PlayKey) -> Option<Hit> {
    let option_id = &key.0;
    if let Some(mut entry) = state.stremio_play_cache.get_mut(key) {
        let cached = entry.value_mut();
        // Skip entries that only have fallbacks (no resolved session yet)
        if cached.session_id.is_nil() {
            return None;
        }
        if state.playback_sessions.contains_key(&cached.session_id) {
            cached.last_accessed_at = std::time::Instant::now();
            let hit = Hit {
                session_id: cached.session_id,
                url: cached.redirect_url.clone(),
            };
            drop(entry);
            info!(option_id = %option_id, "stremio play cache hit — reusing session");
            return Some(hit);
        }
        // Session is gone from memory — clear the resolved session but keep fallbacks
        let cached = entry.value_mut();
        cached.session_id = Uuid::nil();
        cached.redirect_url.clear();
    }
    None
}

/// Remove entries older than TTL. Called opportunistically on cache access.
fn sweep_stremio_cache(
    cache: &dashmap::DashMap<PlayKey, CachedStremioRedirect>,
    locks: &dashmap::DashMap<PlayKey, std::sync::Arc<tokio::sync::Mutex<()>>>,
) {
    let now = std::time::Instant::now();
    cache.retain(|_, v| now.duration_since(v.last_accessed_at) < STREMIO_CACHE_TTL);
    // Sweep orphaned locks (no corresponding cache entry)
    locks.retain(|k, _| cache.contains_key(k));
}

/// Point a play of `key` at a session, keeping what a listing knew of it.
fn remember_session(
    state: &AppState,
    key: PlayKey,
    option: &StreamOption,
    fallbacks: &[StreamOption],
    session_id: Uuid,
    redirect_url: &str,
) {
    let now = std::time::Instant::now();
    state
        .stremio_play_cache
        .entry(key)
        .and_modify(|e| {
            e.session_id = session_id;
            e.redirect_url = redirect_url.to_string();
            e.last_accessed_at = now;
        })
        .or_insert_with(|| CachedStremioRedirect {
            session_id,
            redirect_url: redirect_url.to_string(),
            last_accessed_at: now,
            option: option.clone(),
            fallbacks: fallbacks.to_vec(),
        });
}

/// What a stream listing offers for the episode, each option with the ones listed after it
/// to fall back to. A relisting keeps the session a play already found.
pub(super) fn remember_listing(
    state: &AppState,
    episode: Option<nats_jobs::StreamEpisode>,
    options: &[StreamOption],
) {
    let now = std::time::Instant::now();
    for (i, opt) in options.iter().enumerate() {
        let chain = fallbacks(&options[i + 1..]);
        state
            .stremio_play_cache
            .entry(play_key(&opt.id, episode))
            .and_modify(|e| {
                e.option = opt.clone();
                e.fallbacks = chain.clone();
                e.last_accessed_at = now;
            })
            .or_insert_with(|| CachedStremioRedirect {
                session_id: Uuid::nil(),
                redirect_url: String::new(),
                last_accessed_at: now,
                option: opt.clone(),
                fallbacks: chain,
            });
    }
}

pub(super) fn resolution(opt: &StreamOption) -> &str {
    opt.quality
        .as_ref()
        .and_then(|q| q.get("resolution").and_then(|r| r.as_str()))
        .unwrap_or("SD")
}

fn put_first(options: &mut Vec<StreamOption>, which: impl Fn(&StreamOption) -> bool) {
    if let Some(i) = options.iter().position(which) {
        let picked = options.remove(i);
        options.insert(0, picked);
    }
}

/// Lead with the library title's release on disk, which plays with no debrid host; returns
/// the id it is listed under.
async fn put_on_disk_first(
    state: &AppState,
    media_type: &str,
    id: &str,
    options: &mut Vec<StreamOption>,
) -> Option<String> {
    let target = match library_target(&state.pool, media_type, id).await {
        (Some(movie), _) => ("movie", movie),
        (_, Some(episode)) => ("episode", episode),
        _ => return None,
    };
    let local = crate::routes::admin::stream_local::local_option(state, target.0, target.1)
        .await
        .ok()??;
    let local: StreamOption = serde_json::from_value(local).ok()?;
    let same = |o: &StreamOption| {
        o.release_key.is_some() && o.release_key == local.release_key
            || o.nzb_ref.is_some() && o.nzb_ref == local.nzb_ref
    };
    match options.iter().position(same) {
        Some(i) => {
            let listed = options.remove(i);
            let id = listed.id.clone();
            options.insert(0, listed);
            Some(id)
        }
        None => {
            let id = local.id.clone();
            options.insert(0, local);
            Some(id)
        }
    }
}

/// Order a listing as Stremio is shown it: the release on disk, else the warm one, leads.
/// Returns the ids listed as on disk and as warm.
pub(super) async fn arrange(
    state: &AppState,
    user_id: Uuid,
    media_type: &str,
    id: &str,
    options: &mut Vec<StreamOption>,
) -> (Option<String>, Option<String>) {
    let on_disk = put_on_disk_first(state, media_type, id, options).await;
    let warm = state
        .stream_prewarms
        .warm_option_id(user_id, &format!("stremio:{id}"));
    if let Some(warm) = &warm
        && on_disk.is_none()
    {
        put_first(options, |o| &o.id == warm);
    }
    (on_disk, warm)
}
use crate::video_metadata::VideoProviderRegistry;
use kobbler_core::release_dates;
use kobbler_db::repositories::listed_lengths;

// =============================================================================
// Stremio Protocol Types
// =============================================================================

#[derive(Serialize)]
struct StremioManifest {
    id: &'static str,
    version: &'static str,
    name: &'static str,
    description: &'static str,
    resources: Vec<&'static str>,
    types: Vec<&'static str>,
    catalogs: Vec<()>,
    #[serde(rename = "idPrefixes")]
    id_prefixes: Vec<&'static str>,
}

// =============================================================================
// Stremio Client Capabilities
// =============================================================================

/// Stremio/mpv plays virtually everything natively — broad capabilities
/// so the decision engine chooses DirectPlay whenever possible.
fn stremio_capabilities() -> crate::streaming::decision::ClientCapabilities {
    crate::streaming::decision::ClientCapabilities {
        video_codecs: vec![
            "h264".into(),
            "hevc".into(),
            "av1".into(),
            "vp9".into(),
            "mpeg2video".into(),
            "mpeg4".into(),
            "vp8".into(),
            "theora".into(),
        ],
        audio_codecs: vec![
            "aac".into(),
            "ac3".into(),
            "eac3".into(),
            "dts".into(),
            "opus".into(),
            "flac".into(),
            "vorbis".into(),
            "mp3".into(),
            "truehd".into(),
            "pcm_s16le".into(),
            "pcm_s24le".into(),
        ],
        containers: vec![
            "matroska,webm".into(),
            "mkv".into(),
            "mp4".into(),
            "avi".into(),
            "mov".into(),
            "webm".into(),
            "ts".into(),
            "m2ts".into(),
        ],
        supports_interlaced: Some(true),
        max_height: None,
        hdr_formats: None,
        max_h264_level: None,
        disc_formats: Vec::new(),
    }
}

// =============================================================================
// Auth Helper
// =============================================================================

/// The library movie or episode a Stremio id names, when the library has it.
pub(super) async fn library_target(
    pool: &kobbler_db::db::DbPool,
    media_type: &str,
    id: &str,
) -> (Option<Uuid>, Option<Uuid>) {
    match media_type {
        "movie" => {
            let movie_id: Option<Uuid> =
                sqlx::query_scalar("SELECT id FROM movies WHERE identifiers->>'imdb_id' = $1")
                    .bind(id)
                    .fetch_optional(pool)
                    .await
                    .ok()
                    .flatten();
            (movie_id, None)
        }
        "series" => {
            // "tt1234567:season:episode"
            let parts: Vec<&str> = id.splitn(3, ':').collect();
            let [imdb_id, season, episode] = parts[..] else {
                return (None, None);
            };
            let (Ok(sn), Ok(en)) = (season.parse::<i32>(), episode.parse::<i32>()) else {
                return (None, None);
            };
            let episode_id: Option<Uuid> = sqlx::query_scalar(
                r#"SELECT e.id FROM tv_episodes e
                   JOIN tv_seasons s ON s.id = e.season_id
                   JOIN tv_shows sh ON sh.id = s.show_id
                   WHERE sh.identifiers->>'imdb_id' = $1
                     AND s.season_identifier = $2
                     AND e.episode_identifier = $3"#,
            )
            .bind(imdb_id)
            .bind(sn.to_string())
            .bind(en.to_string())
            .fetch_optional(pool)
            .await
            .ok()
            .flatten();
            (None, episode_id)
        }
        _ => (None, None),
    }
}

async fn apply_preference(
    state: &AppState,
    user_id: Uuid,
    media_type: &str,
    id: &str,
    search_request: &mut nats_jobs::StreamSearchRequest,
) {
    let (movie_id, episode_id) = library_target(&state.pool, media_type, id).await;
    search_request.prefer =
        crate::debrid_outcomes::search_preference(&state.pool, user_id, movie_id, episode_id)
            .await
            .prefer;
    search_request.audio_languages = crate::streaming::decision::search_audio_languages(
        &state.runtime_config.get().await.preferred_audio_language,
    );
}

/// Options that failed for this user before are listed but never fallen back to.
fn fallbacks<'a>(options: impl IntoIterator<Item = &'a StreamOption>) -> Vec<StreamOption> {
    options
        .into_iter()
        .filter(|o| o.playback != Some(nats_jobs::StreamPlayback::Failed))
        .take(5)
        .cloned()
        .collect()
}

async fn validate_stremio_key(pool: &kobbler_db::db::DbPool, api_key: &str) -> Option<Uuid> {
    sqlx::query_scalar!(
        r#"SELECT user_id FROM stremio_api_keys WHERE api_key = $1"#,
        api_key,
    )
    .fetch_optional(pool)
    .await
    .ok()
    .flatten()
}

// =============================================================================
// Handlers
// =============================================================================

/// GET /stremio/{api_key}/manifest.json
pub async fn manifest(
    State(state): State<AppState>,
    Path(api_key): Path<String>,
) -> impl IntoResponse {
    if validate_stremio_key(&state.pool, &api_key).await.is_none() {
        return StatusCode::UNAUTHORIZED.into_response();
    }

    Json(StremioManifest {
        id: "app.kobbler.stremio",
        version: "1.0.0",
        name: "Kobbler",
        description: "Smart debrid streaming with quality profiles and release scoring",
        resources: vec!["stream"],
        types: vec!["movie", "series"],
        catalogs: vec![],
        id_prefixes: vec!["tt"],
    })
    .into_response()
}

/// GET /stremio/{api_key}/stream/{type}/{id}.json
pub async fn stream(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Path((api_key, media_type, id)): Path<(String, String, String)>,
) -> impl IntoResponse {
    let stream_start = std::time::Instant::now();
    let mut timings = StremioStreamTimings::default();

    let auth_start = std::time::Instant::now();
    let Some(user_id) = validate_stremio_key(&state.pool, &api_key).await else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    timings.auth_ms = auth_start.elapsed().as_millis() as u64;

    // Strip trailing .json from the id if the router matched it that way
    let id = id.strip_suffix(".json").unwrap_or(&id);

    let build_search_start = std::time::Instant::now();
    let mut search_request = match media_type.as_str() {
        "movie" => match build_movie_search(id, &state).await {
            Ok(r) => r,
            Err(resp) => return resp,
        },
        "series" => match build_series_search(id, &state).await {
            Ok(r) => r,
            Err(resp) => return resp,
        },
        _ => {
            return Json(StremioStreamResponse { streams: vec![] }).into_response();
        }
    };
    timings.build_search_ms = build_search_start.elapsed().as_millis() as u64;

    let preferred_lookup_start = std::time::Instant::now();
    apply_preference(&state, user_id, &media_type, id, &mut search_request).await;
    timings.preferred_lookup_ms = preferred_lookup_start.elapsed().as_millis() as u64;

    let runtime = state.runtime_config.get().await;
    let client = match build_kobload_client(&runtime) {
        Ok(c) => c,
        Err(e) => return e.into_response(),
    };

    let kobload_call_start = std::time::Instant::now();
    let search_result = match client.stream_search(&search_request).await {
        Ok(r) => r,
        Err(e) => {
            error!(error = %e, "stremio stream search failed");
            return Json(StremioStreamResponse { streams: vec![] }).into_response();
        }
    };
    timings.kobload_call_ms = kobload_call_start.elapsed().as_millis() as u64;

    let base_url = derive_base_url(&headers, &runtime);

    let assemble_start = std::time::Instant::now();
    let mut options = search_result.options;
    let episode = episode_of(Some(&media_type), Some(id));
    let (on_disk, warm) = arrange(&state, user_id, &media_type, id, &mut options).await;
    let streams = stremio_listing::streams(
        &options,
        &stremio_listing::Listing {
            base_url: &base_url,
            api_key: &api_key,
            media_type: &media_type,
            id,
            episode,
            on_disk: on_disk.as_deref(),
            warm: warm.as_deref(),
        },
    );

    remember_listing(&state, episode, &options);
    stremio_next::listed(&state, user_id, id, &options);
    timings.assemble_ms = assemble_start.elapsed().as_millis() as u64;
    timings.total_ms = stream_start.elapsed().as_millis() as u64;
    timings.log_summary(streams.len());

    Json(StremioStreamResponse { streams }).into_response()
}

/// The season and episode a series play names, which pick the file out of a pack.
fn series_episode(query: &PlayQuery) -> Option<nats_jobs::StreamEpisode> {
    episode_of(query.media_type.as_deref(), query.id.as_deref())
}

pub(super) fn episode_of(
    media_type: Option<&str>,
    id: Option<&str>,
) -> Option<nats_jobs::StreamEpisode> {
    if media_type != Some("series") {
        return None;
    }
    let mut parts = id?.splitn(3, ':').skip(1);
    Some(nats_jobs::StreamEpisode {
        season: parts.next()?.parse().ok()?,
        episode: parts.next()?.parse().ok()?,
    })
}

/// How a Stremio play of the option resolves: a session of the title, as kobbler's own
/// players would open it.
pub(super) fn resolve_body(
    option: &StreamOption,
    episode: Option<nats_jobs::StreamEpisode>,
    media: &StremioMedia,
) -> crate::routes::admin::debrid_stream::StreamResolveBody {
    let mut body = crate::routes::admin::debrid_stream::StreamResolveBody {
        debrid_provider_id: Uuid::nil(),
        release_key: None,
        magnet_url: None,
        nzb_ref: None,
        file_id: None,
        media_type: media.media_type.clone(),
        media_id: media.media_id,
        release_title: String::new(),
        debrid_provider: String::new(),
        quality: None,
        capabilities: Some(stremio_capabilities()),
        estimated_duration: None,
        start_time: None,
        auto_create: media.auto_create.clone(),
        preferred_audio_language: None,
        preferred_audio_title: None,
        delivery: crate::routes::admin::streaming::Delivery::Hls,
        episode,
        resolved: None,
    };
    body.apply_option(option);
    // kobload picks by file_id before episode, and an option lists the pack's files in
    // whatever order, so the first one is anyone's episode.
    if episode.is_some() {
        body.file_id = None;
    }
    body
}

/// What every resolve of one Stremio play shares.
struct PlayContext<'a> {
    state: &'a AppState,
    user_id: Uuid,
    episode: Option<nats_jobs::StreamEpisode>,
    media: StremioMedia,
    base_url: String,
    api_key: &'a str,
}

async fn try_resolve_option(
    ctx: &PlayContext<'_>,
    option: &StreamOption,
) -> Option<(Uuid, String)> {
    let PlayContext {
        state,
        user_id,
        episode,
        base_url,
        api_key,
        ..
    } = ctx;
    let (state, episode) = (*state, *episode);
    let auth = crate::routes::PlaybackAuth {
        user_id: *user_id,
        role: "admin".to_string(),
        is_kids: false,
    };
    let body = resolve_body(option, episode, &ctx.media);
    let resolve_resp =
        crate::routes::admin::debrid_stream::stream_resolve(State(state.clone()), auth, Json(body))
            .await
            .into_response();

    let (parts, body) = resolve_resp.into_parts();
    if !parts.status.is_success() {
        warn!(option_id = %option.id, status = %parts.status, "stremio resolve failed");
        return None;
    }

    let body_bytes = axum::body::to_bytes(body, 1024 * 1024).await.ok()?;
    let session_resp: serde_json::Value = serde_json::from_slice(&body_bytes).ok()?;

    let sid = session_resp
        .get("session_id")
        .and_then(|v| v.as_str())
        .and_then(|s| Uuid::parse_str(s).ok())?;

    let redirect_url = format!("{base_url}/stremio/{api_key}/file/{sid}");
    remember_session(
        state,
        play_key(&option.id, episode),
        option,
        &[],
        sid,
        &redirect_url,
    );
    Some((sid, redirect_url))
}

async fn record_play(
    state: &AppState,
    option_id: &str,
    stremio_id: Option<&str>,
    user_id: Uuid,
    session_id: Uuid,
) {
    let Some(stremio_id) = stremio_id else {
        return;
    };
    if let Err(e) = kobbler_db::repositories::stremio_plays::record(
        &state.pool,
        option_id,
        stremio_id,
        user_id,
        session_id,
    )
    .await
    {
        warn!(error = %e, option_id, "stremio play not recorded");
    }
}

/// The release a play of this URL reached before the API last started, as an option.
async fn played_before(
    state: &AppState,
    option_id: &str,
    stremio_id: Option<&str>,
) -> Option<StreamOption> {
    let session =
        kobbler_db::repositories::stremio_plays::session_of(&state.pool, option_id, stremio_id?)
            .await
            .ok()??;
    let option = crate::routes::admin::stream_local::session_option(state, session)
        .await
        .ok()??;
    let mut option: StreamOption = serde_json::from_value(option).ok()?;
    option.id = option_id.to_string();
    Some(option)
}

/// Content the option was listed for, carried on the play URL.
#[derive(Deserialize)]
pub struct PlayQuery {
    #[serde(rename = "type")]
    media_type: Option<String>,
    id: Option<String>,
}

/// Re-run the search stream() listed the option from, ranked the same way, and
/// return that option with the chain of the others to fall back to.
async fn relist(
    state: &AppState,
    user_id: Uuid,
    query: &PlayQuery,
    option_id: &str,
) -> (Option<StreamOption>, Vec<StreamOption>) {
    let (Some(media_type), Some(id)) = (query.media_type.as_deref(), query.id.as_deref()) else {
        return (None, vec![]);
    };
    let Some(options) = search(state, user_id, media_type, id).await else {
        return (None, vec![]);
    };
    let (listed, others): (Vec<_>, Vec<_>) = options.into_iter().partition(|o| o.id == option_id);
    info!(
        option_id,
        found = !listed.is_empty(),
        "stremio play: relisted from a fresh search"
    );
    (listed.into_iter().next(), fallbacks(&others))
}

/// The options a listing of the Stremio id offers, ranked as `stream` ranks them.
pub(super) async fn search(
    state: &AppState,
    user_id: Uuid,
    media_type: &str,
    id: &str,
) -> Option<Vec<StreamOption>> {
    let search_request = match media_type {
        "movie" => build_movie_search(id, state).await,
        "series" => build_series_search(id, state).await,
        _ => return None,
    };
    let mut search_request = search_request.ok()?;
    apply_preference(state, user_id, media_type, id, &mut search_request).await;
    let runtime = state.runtime_config.get().await;
    let client = build_kobload_client(&runtime).ok()?;
    client
        .stream_search(&search_request)
        .await
        .map_err(|e| warn!(error = %e, media_type, id, "stremio search failed"))
        .map(|r| r.options)
        .ok()
}

/// GET /stremio/{api_key}/play/{option_id}
///
/// Resolves the stream via our debrid proxy — Stremio gets a direct play URL
/// backed by HybridIo (local cache + HTTP fallback). Downloads cache locally
/// for instant seeks on replay. Stremio never touches the debrid CDN directly.
///
/// On failure (uncached, DMCA, network error), automatically tries fallback
/// options from the same search results.
pub async fn play(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Path((api_key, option_id)): Path<(String, String)>,
    Query(query): Query<PlayQuery>,
) -> impl IntoResponse {
    let user_id = match validate_stremio_key(&state.pool, &api_key).await {
        Some(id) => id,
        None => return StatusCode::UNAUTHORIZED.into_response(),
    };

    let episode = series_episode(&query);
    let key = play_key(&option_id, episode);
    let watch = |session_id: Uuid| {
        stremio_next::watching(&state, session_id, user_id, query.id.as_deref(), episode)
    };
    // Fast path: check cache without locking
    if let Some(hit) = check_stremio_cache(&state, &key) {
        watch(hit.session_id);
        return Redirect::temporary(&hit.url).into_response();
    }

    // Serialize concurrent resolves for the same option and episode
    let resolve_lock = state
        .stremio_resolve_locks
        .entry(key.clone())
        .or_insert_with(|| std::sync::Arc::new(tokio::sync::Mutex::new(())))
        .clone();
    let _guard = resolve_lock.lock().await;

    // Double-check: another request may have resolved while we waited
    if let Some(hit) = check_stremio_cache(&state, &key) {
        watch(hit.session_id);
        return Redirect::temporary(&hit.url).into_response();
    }

    // Opportunistically sweep expired entries
    sweep_stremio_cache(&state.stremio_play_cache, &state.stremio_resolve_locks);
    stremio_next::sweep(&state);

    let ctx = PlayContext {
        state: &state,
        user_id,
        episode,
        media: media_of(&state, query.media_type.as_deref(), query.id.as_deref()).await,
        base_url: derive_base_url(&headers, &state.runtime_config.get().await),
        api_key: &api_key,
    };
    let played = |sid: Uuid| record_play(&state, &option_id, query.id.as_deref(), user_id, sid);

    let mut known = state
        .stremio_play_cache
        .get(&key)
        .map(|e| (e.option.clone(), e.fallbacks.clone()));
    if known.is_none() {
        known = played_before(&state, &option_id, query.id.as_deref())
            .await
            .map(|option| (option, vec![]));
    }
    let mut relisted = known.is_none();
    let (primary, mut chain) = match known {
        Some((option, chain)) => (Some(option), chain),
        None => relist(&state, user_id, &query, &option_id).await,
    };

    if let Some(option) = &primary
        && let Some((sid, redirect_url)) = try_resolve_option(&ctx, option).await
    {
        watch(sid);
        played(sid).await;
        return Redirect::temporary(&redirect_url).into_response();
    }

    if chain.is_empty() && !relisted {
        chain = relist(&state, user_id, &query, &option_id).await.1;
        relisted = true;
    }

    for (i, alt) in chain.iter().enumerate() {
        let found = match check_stremio_cache(&state, &play_key(&alt.id, episode)) {
            Some(hit) => {
                info!(option_id = %option_id, fallback = %alt.id, "stremio fallback cache hit");
                Some((hit.session_id, hit.url))
            }
            None => try_resolve_option(&ctx, alt).await.inspect(|_| {
                info!(option_id = %option_id, fallback = %alt.id, "stremio fallback succeeded");
            }),
        };
        if let Some((sid, redirect_url)) = found {
            let listed = primary.as_ref().unwrap_or(alt);
            // Stremio replays this option's URL on every reopen of the stream.
            remember_session(&state, key, listed, &chain[i + 1..], sid, &redirect_url);
            watch(sid);
            played(sid).await;
            return Redirect::temporary(&redirect_url).into_response();
        }
    }

    warn!(option_id = %option_id, fallback_count = chain.len(), relisted, "stremio play: all options exhausted");
    StatusCode::SERVICE_UNAVAILABLE.into_response()
}

/// GET /stremio/{api_key}/file/{session_id}
///
/// Stremio direct play endpoint — serves the debrid file with Range support.
/// Validates the stremio API key and delegates to the same logic as stream_play.
pub async fn stream_file(
    State(state): State<AppState>,
    Path((api_key, session_id)): Path<(String, Uuid)>,
    headers: axum::http::HeaderMap,
) -> impl IntoResponse {
    info!(session_id = %session_id, "stremio stream_file request");

    let Some(user_id) = validate_stremio_key(&state.pool, &api_key).await else {
        warn!(session_id = %session_id, "stremio stream_file: invalid API key");
        return StatusCode::UNAUTHORIZED.into_response();
    };

    info!(session_id = %session_id, "stremio stream_file: key valid, calling stream_play");

    // stream_play scopes the session lookup to its owner; the session was
    // created under this key's user in try_resolve_option.
    let auth = crate::routes::PlaybackAuth {
        user_id,
        role: "stremio".to_string(),
        is_kids: false,
    };
    let resp = crate::routes::admin::debrid_play::stream_play(
        State(state.clone()),
        auth,
        axum::extract::Path(session_id),
        headers,
    )
    .await
    .into_response();
    stremio_next::on_read(&state, session_id, resp.headers()).await;

    info!(session_id = %session_id, status = %resp.status(), "stremio stream_file: stream_play returned");
    resp
}

// =============================================================================
// Search Request Builders
// =============================================================================

async fn build_movie_search(
    imdb_id: &str,
    state: &AppState,
) -> Result<nats_jobs::StreamSearchRequest, axum::response::Response> {
    let row = sqlx::query!(
        r#"
        SELECT id, title, year, identifiers, alternate_titles, quality_profile_id, preferred_languages,
               release_date
        FROM movies
        WHERE identifiers->>'imdb_id' = $1
        "#,
        imdb_id,
    )
    .fetch_optional(&state.pool)
    .await
    .map_err(|e| {
        error!(error = %e, "stremio movie lookup failed");
        (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
    })?;

    if let Some(movie) = row {
        // Movie is in library — use its full metadata for best search results
        let identifiers = nats_jobs::MovieIdentifiers {
            tmdb_id: movie
                .identifiers
                .get("tmdb_id")
                .and_then(|v| v.as_str())
                .map(String::from),
            imdb_id: Some(imdb_id.to_string()),
        };

        let quality_overrides =
            movie
                .preferred_languages
                .as_ref()
                .map(|langs| nats_jobs::QualityOverrides {
                    preferred_languages: Some(langs.clone()),
                    ..Default::default()
                });

        let listing = listed_lengths::film(&state.pool, movie.id)
            .await
            .unwrap_or_default();
        let media_want = nats_jobs::MediaWant::Movie {
            title: movie.title.clone(),
            year: movie.year.map(|y| y as u32),
            release_date: movie.release_date.map(|d| d.to_string()),
            home_release_date: listing.home_release_date,
            runtime_minutes: listing.runtime_minutes,
            identifiers: Some(identifiers),
            alternate_titles: crate::wanted::alternate_titles::alternate_titles(
                &movie.title,
                &movie.alternate_titles,
            ),
            quality_profile_id: movie.quality_profile_id,
            quality_overrides,
            in_library: None,
            library_video_height: None,
        };

        Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("movie".to_string()),
            quality_profile_id: movie.quality_profile_id,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        })
    } else {
        // Not in library — resolve IMDB ID to metadata via providers
        resolve_imdb_movie(imdb_id, state).await
    }
}

async fn build_series_search(
    stremio_id: &str,
    state: &AppState,
) -> Result<nats_jobs::StreamSearchRequest, axum::response::Response> {
    // Parse "tt1234567:season:episode"
    let parts: Vec<&str> = stremio_id.splitn(3, ':').collect();
    if parts.len() != 3 {
        return Err(Json(json!({"streams": []})).into_response());
    }
    let imdb_id = parts[0];
    let season_num: i32 = parts[1]
        .parse()
        .map_err(|_| Json(StremioStreamResponse { streams: vec![] }).into_response())?;
    let episode_num: i32 = parts[2]
        .parse()
        .map_err(|_| Json(StremioStreamResponse { streams: vec![] }).into_response())?;

    let show = sqlx::query!(
        r#"
        SELECT id, title, year, identifiers, alternate_titles, quality_profile_id, preferred_languages
        FROM tv_shows
        WHERE identifiers->>'imdb_id' = $1
        "#,
        imdb_id,
    )
    .fetch_optional(&state.pool)
    .await
    .map_err(|e| {
        error!(error = %e, "stremio show lookup failed");
        (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
    })?;

    let season_identifier = season_num.to_string();
    let episode_identifier = episode_num.to_string();

    if let Some(s) = show {
        // Show is in library — use its full metadata
        let identifiers = crate::wanted::tv_identifiers::tv_identifiers(&s.identifiers);

        // Try to find the specific episode for richer metadata
        let ep = sqlx::query!(
            r#"
            SELECT e.id, e.title, e.air_date, e.season_id
            FROM tv_episodes e
            JOIN tv_seasons s ON s.id = e.season_id
            WHERE s.show_id = $1
              AND s.season_identifier = $2
              AND e.episode_identifier = $3
            "#,
            s.id,
            season_identifier,
            episode_identifier,
        )
        .fetch_optional(&state.pool)
        .await
        .ok()
        .flatten();

        let quality_overrides =
            s.preferred_languages
                .as_ref()
                .map(|langs| nats_jobs::QualityOverrides {
                    preferred_languages: Some(langs.clone()),
                    ..Default::default()
                });

        let runtime_minutes = match &ep {
            Some(e) => listed_lengths::episode(&state.pool, e.id)
                .await
                .unwrap_or_default(),
            None => None,
        };
        let (season_premiere, absolute) = match &ep {
            Some(e) => (
                kobbler_db::repositories::tv_seasons::premiere(&state.pool, e.season_id).await,
                kobbler_db::repositories::tv_episodes::absolute_numbers(&state.pool, s.id)
                    .await
                    .ok()
                    .and_then(|all| all.get(&e.id).copied()),
            ),
            None => (None, None),
        };

        let media_want = nats_jobs::MediaWant::TvEpisode {
            absolute,
            show_name: s.title.clone(),
            season: season_identifier,
            episode: episode_identifier,
            year: s.year.map(|y| y as u32),
            air_date: ep.as_ref().and_then(|e| e.air_date.map(|d| d.to_string())),
            identifiers: Some(identifiers),
            alternate_titles: crate::wanted::alternate_titles::alternate_titles(
                &s.title,
                &s.alternate_titles,
            ),
            episode_title: ep.as_ref().and_then(|e| e.title.clone()),
            season_premiere,
            runtime_minutes,
            quality_profile_id: s.quality_profile_id,
            quality_overrides,
        };

        Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("tv".to_string()),
            quality_profile_id: s.quality_profile_id,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        })
    } else {
        // Not in library — resolve IMDB ID to metadata via providers
        resolve_imdb_tv_episode(imdb_id, season_num as u32, episode_num as u32, state).await
    }
}

// =============================================================================
// IMDB Resolution
// =============================================================================

/// Resolve an IMDB movie ID to a search request via metadata providers.
///
/// Tries TMDB first (richest metadata: alternate titles, release date, all IDs),
/// falls back to Cinemeta (title + year only) if TMDB fails.
async fn resolve_imdb_movie(
    imdb_id: &str,
    state: &AppState,
) -> Result<nats_jobs::StreamSearchRequest, axum::response::Response> {
    let registry = VideoProviderRegistry::new(state.pool.clone());

    // Try TMDB: IMDB ID → TMDB ID → full movie details + alternate titles
    if let Ok((movie_ids, _)) = registry.find_by_imdb_id(imdb_id).await
        && let Some(tmdb_id) = movie_ids.first()
        && let Ok(details) = registry.get_movie("tmdb", tmdb_id).await
    {
        let alternate_titles = registry
            .get_movie_alternate_titles(tmdb_id, &details.title)
            .await
            .unwrap_or_default();
        let alternate_titles =
            crate::wanted::alternate_titles::alternate_titles(&details.title, &alternate_titles);

        let identifiers = nats_jobs::MovieIdentifiers {
            tmdb_id: Some(tmdb_id.clone()),
            imdb_id: Some(imdb_id.to_string()),
        };

        let media_want = nats_jobs::MediaWant::Movie {
            title: details.title,
            year: details.year.map(|y| y as u32),
            release_date: details.release_date,
            home_release_date: release_dates::home_release(&details.release_dates_by_region),
            runtime_minutes: details.runtime.filter(|m| *m > 0),
            identifiers: Some(identifiers),
            alternate_titles,
            quality_profile_id: None,
            quality_overrides: None,
            in_library: None,
            library_video_height: None,
        };

        return Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("movie".to_string()),
            quality_profile_id: None,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        });
    }

    // Fallback: Cinemeta (Stremio's own metadata service)
    let http_client = kobbler_core::http::new_client();
    let cinemeta = crate::video_metadata::cinemeta::CinemetaClient::new(http_client);
    if let Ok(result) = cinemeta.lookup_movie(imdb_id).await {
        let identifiers = nats_jobs::MovieIdentifiers {
            tmdb_id: None,
            imdb_id: Some(imdb_id.to_string()),
        };

        let media_want = nats_jobs::MediaWant::Movie {
            home_release_date: None,
            runtime_minutes: None,
            alternate_titles: crate::wanted::alternate_titles::alternate_titles(
                &result.title,
                Vec::<String>::new(),
            ),
            title: result.title,
            year: result.year,
            release_date: None,
            identifiers: Some(identifiers),
            quality_profile_id: None,
            quality_overrides: None,
            in_library: None,
            library_video_height: None,
        };

        return Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("movie".to_string()),
            quality_profile_id: None,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        });
    }

    // All providers failed — bare minimum search with just the IMDB ID
    warn!(imdb_id, "all providers failed to resolve movie IMDB ID");
    let identifiers = nats_jobs::MovieIdentifiers {
        tmdb_id: None,
        imdb_id: Some(imdb_id.to_string()),
    };

    let media_want = nats_jobs::MediaWant::Movie {
        home_release_date: None,
        runtime_minutes: None,
        title: imdb_id.to_string(),
        year: None,
        release_date: None,
        identifiers: Some(identifiers),
        alternate_titles: None,
        quality_profile_id: None,
        quality_overrides: None,
        in_library: None,
        library_video_height: None,
    };

    Ok(nats_jobs::StreamSearchRequest {
        media_want: Some(media_want),
        query: String::new(),
        media_type: Some("movie".to_string()),
        quality_profile_id: None,
        limit: None,
        include_uncached: None,
        prefer: None,
        audio_languages: Vec::new(),
    })
}

/// Resolve an IMDB TV show ID + season/episode to a search request via metadata providers.
///
/// Tries TMDB first (show details + season/episode metadata), then TVMaze IMDB lookup,
/// falls back to Cinemeta if both fail.
async fn resolve_imdb_tv_episode(
    imdb_id: &str,
    season_num: u32,
    episode_num: u32,
    state: &AppState,
) -> Result<nats_jobs::StreamSearchRequest, axum::response::Response> {
    let registry = VideoProviderRegistry::new(state.pool.clone());
    let season_str = season_num.to_string();
    let episode_str = episode_num.to_string();

    // Try TMDB: IMDB ID → TMDB show ID → show details + season details
    if let Ok((_, tv_ids)) = registry.find_by_imdb_id(imdb_id).await
        && let Some(tmdb_id) = tv_ids.first()
        && let Ok(show) = registry.get_tv_show("tmdb", tmdb_id).await
    {
        let alternate_titles = registry
            .get_tv_alternate_titles(tmdb_id, &show.title)
            .await
            .unwrap_or_default();
        let alternate_titles =
            crate::wanted::alternate_titles::alternate_titles(&show.title, &alternate_titles);

        // Try to get episode details for air date and title
        let (episode_title, air_date, runtime_minutes, season_premiere) =
            if let Ok(season) = registry.get_season("tmdb", tmdb_id, season_num).await {
                let ep = season
                    .episodes
                    .iter()
                    .find(|e| e.episode_number == episode_num);
                (
                    ep.and_then(|e| e.title.clone()),
                    ep.and_then(|e| e.air_date.clone()),
                    ep.and_then(|e| e.runtime).filter(|m| *m > 0),
                    season
                        .episodes
                        .iter()
                        .filter_map(|e| e.air_date.clone())
                        .filter(|d| !d.is_empty())
                        .min()
                        .filter(|_| season_num != 0),
                )
            } else {
                (None, None, None, None)
            };

        let identifiers = nats_jobs::TvIdentifiers {
            tmdb_id: Some(tmdb_id.clone()),
            tvdb_id: show.identifiers.tvdb_id.clone(),
            imdb_id: Some(imdb_id.to_string()),
            tvmaze_id: show.identifiers.tvmaze_id.clone(),
        };

        let media_want = nats_jobs::MediaWant::TvEpisode {
            absolute: None,
            show_name: show.title,
            season: season_str,
            episode: episode_str,
            year: show.year.map(|y| y as u32),
            air_date,
            identifiers: Some(identifiers),
            alternate_titles,
            episode_title,
            season_premiere,
            runtime_minutes,
            quality_profile_id: None,
            quality_overrides: None,
        };

        return Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("tv".to_string()),
            quality_profile_id: None,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        });
    }

    // Fallback: TVMaze IMDB lookup
    let http_client = kobbler_core::http::new_client();
    let tvmaze = crate::video_metadata::tvmaze::TvMazeClient::new(http_client.clone());
    if let Ok(result) = tvmaze.lookup_by_imdb(imdb_id).await {
        let identifiers = nats_jobs::TvIdentifiers {
            tmdb_id: None,
            tvdb_id: result.tvdb_id,
            imdb_id: Some(imdb_id.to_string()),
            tvmaze_id: Some(result.tvmaze_id),
        };

        let media_want = nats_jobs::MediaWant::TvEpisode {
            runtime_minutes: None,
            absolute: None,
            alternate_titles: crate::wanted::alternate_titles::alternate_titles(
                &result.title,
                Vec::<String>::new(),
            ),
            show_name: result.title,
            season: season_str,
            episode: episode_str,
            year: result.year,
            air_date: None,
            identifiers: Some(identifiers),
            episode_title: None,
            season_premiere: None,
            quality_profile_id: None,
            quality_overrides: None,
        };

        return Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("tv".to_string()),
            quality_profile_id: None,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        });
    }

    // Fallback: Cinemeta
    let cinemeta = crate::video_metadata::cinemeta::CinemetaClient::new(http_client);
    if let Ok(result) = cinemeta.lookup_series(imdb_id).await {
        let identifiers = nats_jobs::TvIdentifiers {
            tmdb_id: None,
            tvdb_id: None,
            imdb_id: Some(imdb_id.to_string()),
            tvmaze_id: None,
        };

        let media_want = nats_jobs::MediaWant::TvEpisode {
            runtime_minutes: None,
            absolute: None,
            alternate_titles: crate::wanted::alternate_titles::alternate_titles(
                &result.title,
                Vec::<String>::new(),
            ),
            show_name: result.title,
            season: season_str,
            episode: episode_str,
            year: result.year,
            air_date: None,
            identifiers: Some(identifiers),
            episode_title: None,
            season_premiere: None,
            quality_profile_id: None,
            quality_overrides: None,
        };

        return Ok(nats_jobs::StreamSearchRequest {
            media_want: Some(media_want),
            query: String::new(),
            media_type: Some("tv".to_string()),
            quality_profile_id: None,
            limit: None,
            include_uncached: None,
            prefer: None,
            audio_languages: Vec::new(),
        });
    }

    // All providers failed — bare minimum search with IMDB ID
    warn!(
        imdb_id,
        season_num, episode_num, "all providers failed to resolve TV IMDB ID"
    );
    let identifiers = nats_jobs::TvIdentifiers {
        tmdb_id: None,
        tvdb_id: None,
        imdb_id: Some(imdb_id.to_string()),
        tvmaze_id: None,
    };

    let media_want = nats_jobs::MediaWant::TvEpisode {
        runtime_minutes: None,
        absolute: None,
        show_name: imdb_id.to_string(),
        season: season_str,
        episode: episode_str,
        year: None,
        air_date: None,
        identifiers: Some(identifiers),
        alternate_titles: None,
        episode_title: None,
        season_premiere: None,
        quality_profile_id: None,
        quality_overrides: None,
    };

    Ok(nats_jobs::StreamSearchRequest {
        media_want: Some(media_want),
        query: String::new(),
        media_type: Some("tv".to_string()),
        quality_profile_id: None,
        limit: None,
        include_uncached: None,
        prefer: None,
        audio_languages: Vec::new(),
    })
}

// =============================================================================
// Helpers
// =============================================================================

/// Derive the external base URL for Stremio play links.
///
/// Priority:
/// 1. `stremio_base_url` from runtime config (if set)
/// 2. `X-Forwarded-Proto` + `Host` headers (reverse proxy)
/// 3. `Host` header with https
/// 4. Fallback to empty string (relative URLs)
fn derive_base_url(
    headers: &axum::http::HeaderMap,
    _runtime: &kobbler_core::runtime_config::RuntimeConfig,
) -> String {
    // TODO: add stremio_base_url to runtime config for explicit override
    // For now, derive from request headers

    let host = headers
        .get("host")
        .or_else(|| headers.get("x-forwarded-host"))
        .and_then(|v| v.to_str().ok());

    let proto = headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("https");

    match host {
        Some(h) => format!("{proto}://{h}"),
        None => String::new(), // relative URLs as fallback
    }
}

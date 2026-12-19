//! GET /api/v1/admin/stream/{id}/play — the bytes of a debrid session's file.
//!
//! Served from the session's cache file wherever the progressive download has reached
//! (or is about to), and proxied from the debrid host otherwise.

mod gate;
mod local;
mod refusal;
mod remux;
mod upstream;

pub use gate::{GateSpec, session_cue_gate};
pub use upstream::{cache_ahead_url, fresh_cache_url};

use std::path::{Path as FsPath, PathBuf};
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use time::OffsetDateTime;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};
use uuid::Uuid;

use crate::debrid_outcomes::StreamRelease;
use crate::playback::cache_download;
use crate::playback::debrid_stream::session_owner;
use crate::playback::progressive::DownloadTarget;
use crate::request_auth::PlaybackAuth;
use crate::state::AppState;
use kobbler_db::repositories::debrid_cache_files as cache_files;
use kobbler_db::repositories::debrid_cache_files::CacheRelease;
use kobbler_media::streaming::byte_range::{
    ByteRange, RangeRequest, not_satisfiable, requested_range,
};
use kobbler_media::streaming::decision::PlaybackMethod;
use kobbler_media::streaming::dlna;
use kobbler_media::streaming::download_lane::DownloadLane;
use kobbler_media::streaming::download_meter::DownloadMeter;
use kobbler_media::streaming::feed::{FeedSource, FeedTicket, StreamFeed, metered};

pub struct PlaySession {
    pub id: Uuid,
    pub media_type: String,
    pub media_id: Uuid,
    pub debrid_provider_id: Option<Uuid>,
    pub release_key: Option<String>,
    pub nzb_ref: Option<nats_jobs::NzbRef>,
    pub file_id: Option<i32>,
    pub debrid_provider: String,
    pub filename: String,
    pub filesize: i64,
    pub release_title: String,
    pub cache_path: Option<String>,
    pub debrid_url: Option<String>,
    pub debrid_cache_url: Option<String>,
    pub debrid_url_expires_at: Option<OffsetDateTime>,
}

#[derive(Default)]
struct Live {
    feed: Option<Arc<StreamFeed>>,
    meter: Option<Arc<DownloadMeter>>,
    is_direct_play: bool,
    audio_stream: Option<i32>,
    resume: Option<CancellationToken>,
}

impl Live {
    fn serving_from(&self, source: FeedSource) {
        if let Some(f) = &self.feed {
            f.serving_from(source);
        }
    }
}

pub async fn stream_play(
    State(state): State<AppState>,
    auth: PlaybackAuth,
    Path(session_id): Path<Uuid>,
    headers: HeaderMap,
) -> Response {
    let session = match PlaySession::load(
        &state.pool,
        session_id,
        session_owner(auth.user_id, &auth.role),
    )
    .await
    {
        Ok(Some(s)) => Arc::new(s),
        Ok(None) => {
            warn!(session_id = %session_id, "stream_play: session not found in DB");
            return (StatusCode::NOT_FOUND, "session not found").into_response();
        }
        Err(e) => {
            error!(session_id = %session_id, error = %e, "stream_play: database error");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
    };

    let live = touch(&state, &session).await;
    if let Some(cancel) = live.resume.clone() {
        resume_download(&state, &session, live.meter.clone(), cancel).await;
    }
    let ticket = live.feed.as_ref().map(StreamFeed::open);
    let mut resp = respond(&state, &session, &live, &headers).await;
    if resp.status().is_success() {
        let resource = if resp.headers().contains_key(header::ACCEPT_RANGES) {
            dlna::Resource::Original
        } else {
            dlna::Resource::Transcoded
        };
        dlna::add_headers(resp.headers_mut(), &headers, resource);
    }
    metered_response(resp, ticket)
}

/// Keep the in-memory session alive, and restart its download if the idle reaper
/// stopped it short.
async fn touch(state: &AppState, session: &PlaySession) -> Live {
    let Some((mut live, stopped)) = touch_session(state, session) else {
        return Live::default();
    };
    // The cache file is sized with no session guard held: the guard is a blocking lock
    // on its DashMap shard, and the stat goes to disk.
    if stopped && on_disk(session).await < session.filesize.max(0) as u64 {
        // Another request may have restarted the download while the file was sized.
        if let Some(mut ps) = state.playback_sessions.get_mut(&session.id)
            && ps
                .download_cancel
                .as_ref()
                .is_some_and(|c| c.is_cancelled())
        {
            let fresh = CancellationToken::new();
            ps.download_cancel = Some(fresh.clone());
            live.resume = Some(fresh);
        }
    }
    live
}

/// The session's live state, and whether the idle reaper stopped its download.
fn touch_session(state: &AppState, session: &PlaySession) -> Option<(Live, bool)> {
    let mut ps = state.playback_sessions.get_mut(&session.id)?;
    ps.touch();
    // A session reading along with a download ahead has no writer of its own to restart.
    let stopped = ps
        .download_cancel
        .as_ref()
        .is_some_and(|c| c.is_cancelled())
        && !crate::playback::debrid_open::release_key(
            session.release_key.as_deref(),
            session.file_id,
        )
        .is_some_and(|k| state.downloads_ahead.contains(&k));
    let live = Live {
        feed: ps.feed.clone(),
        meter: ps.download.clone(),
        is_direct_play: ps.decision.method == PlaybackMethod::DirectPlay,
        audio_stream: (!ps.audio_metas.is_empty()).then_some(ps.decision.audio_stream_index),
        resume: None,
    };
    Some((live, stopped))
}

async fn on_disk(session: &PlaySession) -> u64 {
    match session.cache_path.as_deref() {
        Some(p) => tokio::fs::metadata(p).await.map_or(0, |m| m.len()),
        None => 0,
    }
}

async fn resume_download(
    state: &AppState,
    session: &Arc<PlaySession>,
    meter: Option<Arc<DownloadMeter>>,
    cancel: CancellationToken,
) {
    let bg_state = state.clone();
    let session = session.clone();
    info!(session_id = %session.id, "Resuming stopped download");
    tokio::spawn(async move {
        let Ok(url) =
            upstream::cache_ahead_url(&bg_state, &session, nats_jobs::StreamPriority::User).await
        else {
            cancel.cancel();
            return;
        };
        let cache_path = PathBuf::from(session.cache_path.as_deref().unwrap_or(""));
        let on_disk = tokio::fs::metadata(&cache_path)
            .await
            .map_or(0, |m| m.len());
        let meter =
            meter.unwrap_or_else(|| DownloadMeter::new(session.filesize.max(0) as u64, on_disk));
        let target = session.download_target(url, cache_path);
        cache_download::for_session(&bg_state, target, cancel, meter).await;
    });
}

impl PlaySession {
    pub async fn load(
        pool: &sqlx::PgPool,
        session_id: Uuid,
        owner: Option<Uuid>,
    ) -> Result<Option<Self>, sqlx::Error> {
        let row = sqlx::query!(
            r#"
            SELECT id, media_type, media_id, debrid_provider_id, release_key, file_id, debrid_provider, filename,
                   filesize, release_title,
                   nzb_ref AS "nzb_ref: sqlx::types::Json<nats_jobs::NzbRef>",
                   cache_path AS "cache_path?",
                   debrid_url AS "debrid_url?",
                   debrid_cache_url,
                   debrid_url_expires_at AS "debrid_url_expires_at?"
            FROM debrid_stream_sessions
            WHERE id = $1 AND ($2::uuid IS NULL OR user_id = $2)
            "#,
            session_id,
            owner,
        )
        .fetch_optional(pool)
        .await?;
        Ok(row.map(|s| Self {
            id: s.id,
            media_type: s.media_type,
            media_id: s.media_id,
            debrid_provider_id: s.debrid_provider_id,
            release_key: s.release_key,
            nzb_ref: s.nzb_ref.map(|sqlx::types::Json(r)| r),
            file_id: s.file_id,
            debrid_provider: s.debrid_provider,
            filename: s.filename,
            filesize: s.filesize,
            release_title: s.release_title,
            cache_path: s.cache_path,
            debrid_url: s.debrid_url,
            debrid_cache_url: s.debrid_cache_url,
            debrid_url_expires_at: s.debrid_url_expires_at,
        }))
    }

    pub fn provider_id(&self) -> Option<Uuid> {
        self.debrid_provider_id
            .or_else(|| Uuid::parse_str(&self.debrid_provider).ok())
    }

    pub fn download_target(&self, url: String, cache_path: PathBuf) -> DownloadTarget {
        DownloadTarget {
            session_id: self.id,
            url,
            cache_path,
            filesize: self.filesize,
            release: CacheRelease {
                debrid_provider_id: self.provider_id(),
                release_key: self.release_key.clone(),
                file_id: self.file_id,
                filename: self.filename.clone(),
            },
            lane: DownloadLane::viewer(),
        }
    }
}

async fn respond(
    state: &AppState,
    session: &Arc<PlaySession>,
    live: &Live,
    headers: &HeaderMap,
) -> Response {
    let total = session.filesize.max(0) as u64;
    let content_type = guess_video_content_type(&session.filename);
    // DirectPlay clients accept the raw container, so partial MKV/AVI bytes are fine.
    let remux = !live.is_direct_play && needs_remux(&session.filename);
    let local_path = session.cache_path.as_deref().map(PathBuf::from);
    let requested = requested_range(headers, total);
    if requested == RangeRequest::Unsatisfiable && !remux {
        return not_satisfiable(total);
    }

    if let Some(path) = &local_path
        && total > 0
        && let Ok(meta) = tokio::fs::metadata(path).await
        && meta.len() > 0
    {
        let on_disk = meta.len();
        let complete = on_disk >= total;
        if complete {
            info!(session_id = %session.id, "serving from complete local cache");
            cache_files::touch_in_background(&state.pool, &path.to_string_lossy());
            if remux {
                live.serving_from(FeedSource::Local);
                return remux::remux_local_file(path, live.audio_stream).await;
            }
        }
        let (range, partial) = served_range(requested, total);
        let reachable = complete
            || range.end < on_disk
            || live
                .meter
                .as_ref()
                .is_some_and(|m| m.is_live() && range.start <= m.reach().max(on_disk));
        if !remux && reachable {
            live.serving_from(FeedSource::Local);
            let gate = session_cue_gate(
                state,
                session.id,
                gate_spec(session, Some(path), upstream::cached_url(session)),
            )
            .await;
            return local::serve(local::LocalRead {
                path: path.clone(),
                total,
                range,
                partial,
                content_type,
                gate,
                meter: live.meter.clone(),
                feed: live.feed.clone(),
                remainder: upstream::Remainder {
                    state: state.clone(),
                    session: session.clone(),
                },
            })
            .await;
        }
    }

    let url = match upstream::playable_url(state, session).await {
        Ok(url) => url,
        Err(resp) => return resp,
    };
    let _ = sqlx::query!(
        "UPDATE debrid_stream_sessions SET updated_at = NOW() WHERE id = $1",
        session.id,
    )
    .execute(&state.pool)
    .await;

    let release = StreamRelease {
        debrid_provider_id: session.provider_id(),
        release_key: session.release_key.clone(),
        file_id: session.file_id,
        release_title: session.release_title.clone(),
        filename: session.filename.clone(),
    };
    if remux {
        live.serving_from(FeedSource::Proxy);
        return remux::remux_proxy_stream(&url, live.audio_stream).await;
    }

    let gate = session_cue_gate(
        state,
        session.id,
        gate_spec(session, local_path.as_deref(), Some(url.clone())),
    )
    .await;
    match upstream::proxy_stream(&url, total, content_type, headers, gate).await {
        upstream::Proxied::Served(resp) => {
            live.serving_from(FeedSource::Proxy);
            resp
        }
        upstream::Proxied::Refused { status, code } => {
            refusal::answer(
                state,
                refusal::Refusal {
                    session_id: session.id,
                    release: &release,
                    meter: live.meter.as_deref(),
                    status,
                    code: code.as_deref(),
                },
            )
            .await
        }
        upstream::Proxied::Unreachable => {
            (StatusCode::BAD_GATEWAY, "upstream connection failed").into_response()
        }
    }
}

fn gate_spec<'a>(
    session: &'a PlaySession,
    local: Option<&'a FsPath>,
    url: Option<String>,
) -> GateSpec<'a> {
    GateSpec {
        release_key: crate::playback::debrid_open::release_key(
            session.release_key.as_deref(),
            session.file_id,
        ),
        filename: &session.filename,
        filesize: session.filesize,
        local,
        url,
    }
}

/// The range to serve and whether it is a 206.
fn served_range(requested: RangeRequest, total: u64) -> (ByteRange, bool) {
    match requested.part() {
        Some(range) => (range, true),
        None => (
            ByteRange {
                start: 0,
                end: total - 1,
            },
            false,
        ),
    }
}

fn metered_response(resp: Response, ticket: Option<FeedTicket>) -> Response {
    let Some(ticket) = ticket.filter(|_| resp.status().is_success()) else {
        return resp;
    };
    let (parts, body) = resp.into_parts();
    Response::from_parts(
        parts,
        Body::from_stream(metered(body.into_data_stream(), ticket)),
    )
}

fn guess_video_content_type(filename: &str) -> &'static str {
    let ext = filename.rsplit('.').next().unwrap_or("").to_lowercase();
    match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "mkv" => "video/x-matroska",
        "webm" => "video/webm",
        "avi" => "video/x-msvideo",
        "mov" => "video/quicktime",
        "ts" => "video/mp2t",
        "wmv" => "video/x-ms-wmv",
        _ => "video/mp4",
    }
}

/// Container formats that browsers cannot natively play and need an on-the-fly remux to
/// fragmented MP4.
fn needs_remux(filename: &str) -> bool {
    let ext = filename.rsplit('.').next().unwrap_or("").to_lowercase();
    matches!(ext.as_str(), "mkv" | "avi" | "ts" | "m2ts" | "flv" | "wmv")
}

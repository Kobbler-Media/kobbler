//! Looking inside a scanned file before sorting it, and deleting or moving it on disk.

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::path::PathBuf;
use std::time::Duration;
use time::OffsetDateTime;
use uuid::Uuid;

use kobbler_acquire::media_root_disk;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::media_root_files;
use kobbler_media::ffmpeg::{preview, probe};
use kobbler_media::streaming::byte_range::{RangeRequest, requested_range};

const PROBE_TIMEOUT: Duration = Duration::from_secs(15);
const CACHE: &str = "private, max-age=3600";
/// Short of the very end, where there is often nothing left to decode.
const LATEST: f64 = 0.98;

#[derive(Deserialize)]
pub struct FileIds {
    pub file_ids: Vec<Uuid>,
}

/// POST /api/v1/admin/media-roots/files/bulk-delete
pub async fn bulk_delete(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<FileIds>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let (deleted, failed) =
        media_root_disk::delete(&state.pool, state.search.as_ref(), &body.file_ids).await;
    Json(json!({ "deleted": deleted, "failed": failed })).into_response()
}

#[derive(Deserialize)]
pub struct MoveFiles {
    pub file_ids: Vec<Uuid>,
    /// Below each file's own media root; "" for its top.
    pub directory: String,
}

/// POST /api/v1/admin/media-roots/files/bulk-move
pub async fn bulk_move(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<MoveFiles>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let folder = match media_root_disk::relative_folder(&body.directory) {
        Ok(folder) => folder,
        Err(e) => return (StatusCode::BAD_REQUEST, e.to_string()).into_response(),
    };
    let (moved, failed) =
        media_root_disk::move_to(&state.pool, state.search.as_ref(), &body.file_ids, &folder).await;
    Json(json!({ "moved": moved, "failed": failed })).into_response()
}

async fn path_of(state: &AppState, auth: &AuthUser, id: Uuid) -> Result<PathBuf, Response> {
    auth.require_contributor()
        .map_err(IntoResponse::into_response)?;
    match media_root_files::get_by_id(&state.pool, id).await {
        Ok(Some(file)) => Ok(PathBuf::from(file.file_path)),
        Ok(None) => Err(StatusCode::NOT_FOUND.into_response()),
        Err(e) => Err((StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response()),
    }
}

#[derive(Default, Serialize)]
struct FileProbe {
    file_size: Option<u64>,
    #[serde(with = "time::serde::rfc3339::option")]
    modified_at: Option<OffsetDateTime>,
    duration_seconds: Option<f64>,
    width: Option<i32>,
    height: Option<i32>,
    video_codec: Option<String>,
    audio_codecs: Option<Vec<String>>,
    audio_languages: Option<Vec<String>>,
    subtitle_languages: Option<Vec<String>>,
    container: Option<String>,
}

fn distinct(values: impl Iterator<Item = String>) -> Vec<String> {
    let mut seen = Vec::new();
    for value in values {
        if !seen.contains(&value) {
            seen.push(value);
        }
    }
    seen
}

async fn probed(path: &std::path::Path) -> Option<probe::ProbeResult> {
    tokio::time::timeout(PROBE_TIMEOUT, probe::probe(path))
        .await
        .ok()?
        .ok()
}

/// GET /api/v1/admin/media-roots/files/{id}/probe
pub async fn probe_file(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> Response {
    let path = match path_of(&state, &auth, id).await {
        Ok(path) => path,
        Err(response) => return response,
    };
    let on_disk = tokio::fs::metadata(&path).await.ok();
    let mut out = FileProbe {
        file_size: on_disk.as_ref().map(|m| m.len()),
        modified_at: on_disk.and_then(|m| m.modified().ok()).map(Into::into),
        ..Default::default()
    };
    if let Some(p) = probed(&path).await {
        let video = p.video_streams.into_iter().next();
        out.duration_seconds = p.format.duration_seconds;
        out.container = Some(p.format.format_name);
        out.width = video.as_ref().map(|v| v.width);
        out.height = video.as_ref().map(|v| v.height);
        out.video_codec = video.map(|v| v.codec);
        out.audio_codecs = Some(distinct(p.audio_streams.iter().map(|a| a.codec.clone())));
        out.audio_languages = Some(distinct(
            p.audio_streams.into_iter().filter_map(|a| a.language),
        ));
        out.subtitle_languages = Some(distinct(
            p.subtitle_streams.into_iter().filter_map(|s| s.language),
        ));
    }
    Json(out).into_response()
}

#[derive(Deserialize)]
pub struct PreviewQuery {
    /// How far through the file, 0 to 1
    #[serde(default)]
    pub at: f64,
    pub w: Option<u32>,
}

fn no_video() -> Response {
    (StatusCode::UNPROCESSABLE_ENTITY, "No video to show").into_response()
}

/// The file and the second `at` falls on.
async fn moment(
    state: &AppState,
    auth: &AuthUser,
    id: Uuid,
    at: f64,
) -> Result<(PathBuf, f64), Response> {
    let path = path_of(state, auth, id).await?;
    let probe = probed(&path).await.ok_or_else(no_video)?;
    if probe.video_streams.is_empty() {
        return Err(no_video());
    }
    let at = if at.is_finite() {
        at.clamp(0.0, LATEST)
    } else {
        0.0
    };
    Ok((path, probe.format.duration_seconds.unwrap_or(0.0) * at))
}

/// GET /api/v1/admin/media-roots/files/{id}/frame
pub async fn frame(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Query(query): Query<PreviewQuery>,
) -> Response {
    let (path, at) = match moment(&state, &auth, id, query.at).await {
        Ok(moment) => moment,
        Err(response) => return response,
    };
    let width = query.w.unwrap_or(480).clamp(64, 1920);
    match preview::still(&path, at, width).await {
        Some(jpeg) => (
            [
                (header::CONTENT_TYPE, "image/jpeg"),
                (header::CACHE_CONTROL, CACHE),
            ],
            jpeg,
        )
            .into_response(),
        None => no_video(),
    }
}

/// GET /api/v1/admin/media-roots/files/{id}/clip.mp4
pub async fn clip(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
    Query(query): Query<PreviewQuery>,
    headers: HeaderMap,
) -> Response {
    let (path, at) = match moment(&state, &auth, id, query.at).await {
        Ok(moment) => moment,
        Err(response) => return response,
    };
    let bytes = match preview::clip(&path, at).await {
        Ok(bytes) => bytes,
        Err(e) => {
            tracing::warn!(file_id = %id, error = %e, "Could not make a clip");
            return no_video();
        }
    };
    let common = [
        (header::CONTENT_TYPE, "video/mp4"),
        (header::CACHE_CONTROL, CACHE),
        (header::ACCEPT_RANGES, "bytes"),
    ];
    let size = bytes.len() as u64;
    // Safari plays nothing that does not answer ranges.
    match requested_range(&headers, size) {
        RangeRequest::Whole => (common, bytes).into_response(),
        RangeRequest::Part(r) => (
            StatusCode::PARTIAL_CONTENT,
            common,
            [(header::CONTENT_RANGE, r.content_range(size))],
            bytes[r.start as usize..=r.end as usize].to_vec(),
        )
            .into_response(),
        RangeRequest::Unsatisfiable => StatusCode::RANGE_NOT_SATISFIABLE.into_response(),
    }
}

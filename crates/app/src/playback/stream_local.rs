//! GET /api/v1/admin/stream/local — a title's release that is already on disk, offered as
//! a stream option so playing it needs no search and no debrid host.

use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::playback::debrid_open::{complete_cache_entry, release_key};
use crate::request_auth::PlaybackAuth;
use crate::state::AppState;

#[derive(Deserialize)]
pub struct LocalQuery {
    pub media_type: String,
    pub media_id: Uuid,
}

pub async fn local_release(
    State(state): State<AppState>,
    auth: PlaybackAuth,
    Query(q): Query<LocalQuery>,
) -> Response {
    // A Kids profile goes through the search, which decides what it may play.
    if auth.is_kids {
        return StatusCode::NOT_FOUND.into_response();
    }
    match local_option(&state, &q.media_type, q.media_id).await {
        Ok(Some(option)) => Json(option).into_response(),
        Ok(None) => StatusCode::NOT_FOUND.into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

/// The release of the title last watched, or else one opened since, when its file is complete on
/// disk or being downloaded ahead, in the shape of a search result. A release watched before
/// that one is not offered: the viewer moved off it. One that never played says nothing.
pub async fn local_option(
    state: &AppState,
    media_type: &str,
    media_id: Uuid,
) -> Result<Option<Value>, sqlx::Error> {
    let releases = sqlx::query_as!(
        Release,
        r#"
        SELECT release_key AS "release_key!", file_id, release_title, filename, filesize, quality,
               debrid_provider, debrid_provider_id AS "debrid_provider_id!", nzb_ref
        FROM debrid_stream_sessions s
        CROSS JOIN (
            SELECT MAX(played_at) AS at FROM debrid_stream_sessions
            WHERE media_type = $1 AND media_id = $2
              AND release_key IS NOT NULL AND debrid_provider_id IS NOT NULL
        ) watched
        WHERE s.media_type = $1 AND s.media_id = $2
          AND s.release_key IS NOT NULL AND s.debrid_provider_id IS NOT NULL
          AND (s.played_at = watched.at
               OR s.played_at IS NULL AND s.created_at > COALESCE(watched.at, '-infinity'))
        ORDER BY s.played_at DESC NULLS LAST, s.created_at DESC
        LIMIT 10
        "#,
        media_type,
        media_id,
    )
    .fetch_all(&state.pool)
    .await?;
    for r in releases {
        let downloading = release_key(Some(&r.release_key), r.file_id)
            .is_some_and(|key| state.downloads_ahead.contains(&key));
        if downloading
            || complete_cache_entry(state, r.debrid_provider_id, Some(&r.release_key), r.file_id)
                .await
                .is_some()
        {
            return Ok(Some(option_of(r)));
        }
    }
    Ok(None)
}

/// The release a session played, in the shape of a search result.
pub async fn session_option(
    state: &AppState,
    session_id: Uuid,
) -> Result<Option<Value>, sqlx::Error> {
    let row = sqlx::query_as!(
        Release,
        r#"
        SELECT release_key AS "release_key!", file_id, release_title, filename, filesize, quality,
               debrid_provider, debrid_provider_id AS "debrid_provider_id!", nzb_ref
        FROM debrid_stream_sessions
        WHERE id = $1 AND release_key IS NOT NULL AND debrid_provider_id IS NOT NULL
        "#,
        session_id,
    )
    .fetch_optional(&state.pool)
    .await?;
    Ok(row.map(option_of))
}

struct Release {
    release_key: String,
    file_id: Option<i32>,
    release_title: String,
    filename: String,
    filesize: i64,
    quality: Option<Value>,
    debrid_provider: String,
    debrid_provider_id: Uuid,
    nzb_ref: Option<Value>,
}

fn option_of(r: Release) -> Value {
    let files = r
        .file_id
        .map(|id| vec![json!({ "id": id, "path": r.filename, "size": r.filesize })])
        .unwrap_or_default();
    json!({
            "id": format!("local-{}-{}", r.release_key, r.file_id.unwrap_or(-1)),
            "release_title": r.release_title,
            "size": r.filesize,
            "indexer": "cache",
            "release_key": r.release_key,
            "quality": r.quality,
            "total_score": 1.0,
            "match_score": 1.0,
            "quality_score": 1.0,
            "debrid_provider": r.debrid_provider,
            "debrid_provider_id": r.debrid_provider_id,
            "cached": true,
            "source_type": if r.nzb_ref.is_some() { "usenet" } else { "torrent" },
            "nzb_ref": r.nzb_ref,
            "availability": "ready",
            "files": files,
    })
}

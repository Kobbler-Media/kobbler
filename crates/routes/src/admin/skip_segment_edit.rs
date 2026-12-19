//! Skip points fixed by hand: PUT /movies/files/{id}/skip-segments and
//! /tv/episodes/files/{id}/skip-segments.
//!
//! Each type named in `types` is replaced as a whole by the spans sent for it, and
//! none means "nothing to skip". Types not named keep what detection found.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use kobbler_app::playback::streaming::load_skip_segments;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_db::media_types::MediaType;
use kobbler_db::repositories::{
    episode_skip_segments, movie_files, movie_skip_segments, tv_episode_files,
};

// The tables' CHECK constraints: movies have no intros or recaps.
const EPISODE_TYPES: &[&str] = &["intro", "recap", "credits", "post_credits_scene"];
const MOVIE_TYPES: &[&str] = &["credits", "post_credits_scene"];

/// One segment type and the spans it should now hold.
type TypeEdit<'a> = (&'a str, Vec<(f64, f64)>);

#[derive(Debug, Deserialize)]
pub struct SkipSegmentEdit {
    types: Vec<String>,
    segments: Vec<SkipSpan>,
}

#[derive(Debug, Deserialize)]
pub struct SkipSpan {
    segment_type: String,
    start_seconds: f64,
    end_seconds: f64,
}

pub async fn set_movie_file_segments(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(file_id): Path<Uuid>,
    Json(body): Json<SkipSegmentEdit>,
) -> Response {
    save(&state, &auth, MediaType::Movie, file_id, body).await
}

pub async fn set_episode_file_segments(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(file_id): Path<Uuid>,
    Json(body): Json<SkipSegmentEdit>,
) -> Response {
    save(&state, &auth, MediaType::Episode, file_id, body).await
}

fn bad(message: &str) -> Response {
    (StatusCode::BAD_REQUEST, Json(json!({ "error": message }))).into_response()
}

fn failed(e: impl std::fmt::Display) -> Response {
    tracing::warn!(error = %e, "Failed to save skip segments");
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": "Could not save the skip points" })),
    )
        .into_response()
}

/// Spans per named type, or the reason the edit is refused.
fn validate(
    body: &SkipSegmentEdit,
    media_type: MediaType,
) -> Result<Vec<TypeEdit<'_>>, &'static str> {
    let editable = if media_type == MediaType::Movie {
        MOVIE_TYPES
    } else {
        EPISODE_TYPES
    };
    if body.types.is_empty() {
        return Err("Name at least one kind of skip point to change");
    }
    if body.types.iter().any(|t| !editable.contains(&t.as_str())) {
        return Err(if media_type == MediaType::Movie {
            "Only credits and post-credits scenes can be set on a movie"
        } else {
            "Only intros, recaps, credits and post-credits scenes can be set here"
        });
    }
    let mut out = Vec::new();
    for kind in &body.types {
        let mut spans: Vec<(f64, f64)> = body
            .segments
            .iter()
            .filter(|s| &s.segment_type == kind)
            .map(|s| (s.start_seconds, s.end_seconds))
            .collect();
        spans.sort_by(|a, b| a.0.total_cmp(&b.0));
        if spans
            .iter()
            .any(|&(s, e)| !s.is_finite() || !e.is_finite() || s < 0.0 || e <= s)
        {
            return Err("Each skip point must end after it starts");
        }
        if spans.windows(2).any(|w| w[1].0 < w[0].1) {
            return Err("Skip points of the same kind cannot overlap");
        }
        out.push((kind.as_str(), spans));
    }
    if body
        .segments
        .iter()
        .any(|s| !body.types.contains(&s.segment_type))
    {
        return Err("A skip point's kind must be one of the kinds being changed");
    }
    Ok(out)
}

async fn save(
    state: &AppState,
    auth: &AuthUser,
    media_type: MediaType,
    file_id: Uuid,
    body: SkipSegmentEdit,
) -> Response {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    let edits = match validate(&body, media_type) {
        Ok(v) => v,
        Err(message) => return bad(message),
    };
    let exists = match media_type {
        MediaType::Movie => movie_files::get(&state.pool, file_id)
            .await
            .map(|f| f.is_some()),
        _ => tv_episode_files::get(&state.pool, file_id)
            .await
            .map(|f| f.is_some()),
    };
    match exists {
        Ok(true) => {}
        Ok(false) => {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({ "error": "File not found" })),
            )
                .into_response();
        }
        Err(e) => return failed(e),
    }

    let mut tx = match state.pool.begin().await {
        Ok(tx) => tx,
        Err(e) => return failed(e),
    };
    for (kind, spans) in &edits {
        let result = match media_type {
            MediaType::Movie => {
                movie_skip_segments::replace_by_hand(&mut tx, file_id, kind, spans).await
            }
            _ => episode_skip_segments::replace_by_hand(&mut tx, file_id, kind, spans).await,
        };
        if let Err(e) = result {
            return failed(e);
        }
    }
    if let Err(e) = tx.commit().await {
        return failed(e);
    }

    let segments = load_skip_segments(&state.pool, media_type, file_id).await;
    let value = serde_json::to_value(&segments).unwrap_or_else(|_| json!([]));
    let kind = if media_type == MediaType::Movie {
        "movie"
    } else {
        "episode"
    };
    let _ = state.library_events.send(LibraryEvent::skip_segments_ready(
        file_id,
        kind.to_string(),
        value.clone(),
    ));
    Json(json!({ "segments": value })).into_response()
}

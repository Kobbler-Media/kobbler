//! The "To sort" tab: what still waits for a decision, and placing files as
//! episodes of one show.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;
use time::OffsetDateTime;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::media_root_identity::CandidateExtras;
use kobbler_db::repositories::{media_root_files, media_root_inbox, media_roots};
use kobbler_search::search;

const INBOX_LIMIT: i64 = 20_000;

/// The candidate fields the inbox shows; the full list stays on the file.
const CANDIDATE_FIELDS: &[&str] = &[
    "provider",
    "provider_id",
    "title",
    "year",
    "poster_url",
    "cover_url",
    "authors",
    "narrator",
    "confidence",
    "identifiers",
    "resolved",
];

#[derive(Serialize)]
pub struct InboxItem {
    pub id: Uuid,
    pub file_path: String,
    pub file_name: String,
    pub file_size: Option<i64>,
    pub match_status: String,
    pub interpretation: Option<Value>,
    pub candidate: Option<Value>,
    pub candidate_count: i32,
    pub available: bool,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
    /// When the file was last written
    #[serde(with = "time::serde::rfc3339::option")]
    pub modified_at: Option<OffsetDateTime>,
}

fn trim_candidate(c: Value) -> Value {
    match c {
        Value::Object(o) => Value::Object(
            o.into_iter()
                .filter(|(k, _)| CANDIDATE_FIELDS.contains(&k.as_str()))
                .collect(),
        ),
        other => other,
    }
}

/// GET /api/v1/admin/media-roots/{id}/inbox
pub async fn inbox(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> Response {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    match media_roots::get_by_id(&state.pool, id).await {
        Ok(Some(_)) => {}
        Ok(None) => return StatusCode::NOT_FOUND.into_response(),
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
    match media_root_inbox::list(&state.pool, id, INBOX_LIMIT).await {
        Ok((rows, total)) => {
            let items: Vec<InboxItem> = rows
                .into_iter()
                .map(|r| InboxItem {
                    id: r.id,
                    file_path: r.file_path,
                    file_name: r.file_name,
                    file_size: r.file_size,
                    match_status: r.match_status,
                    interpretation: r.interpretation,
                    candidate: r.candidate.filter(|c| !c.is_null()).map(trim_candidate),
                    candidate_count: r.candidate_count,
                    available: r.available,
                    created_at: r.created_at,
                    modified_at: r.modified_at,
                })
                .collect();
            Json(json!({ "items": items, "total": total })).into_response()
        }
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

#[derive(Deserialize)]
pub struct EpisodePlacement {
    pub file_id: Uuid,
    pub season: u32,
    pub episodes: Vec<u32>,
}

#[derive(Deserialize)]
pub struct PlaceEpisodesRequest {
    pub placements: Vec<EpisodePlacement>,
    pub provider: String,
    pub provider_id: String,
    pub title: String,
    #[serde(
        default,
        deserialize_with = "crate::media_roots::deserialize_year_flexible"
    )]
    pub year: Option<i32>,
    #[serde(flatten)]
    pub extras: CandidateExtras,
}

fn bad(msg: impl Into<String>) -> Response {
    (StatusCode::BAD_REQUEST, msg.into()).into_response()
}

/// The file's reading with the person's season and episode in place of the
/// scanner's guess. Resolving needs `path` and `success` even when the scanner
/// read nothing from the name.
fn placed_interpretation(
    file: &media_root_files::MediaRootFileRow,
    placement: &EpisodePlacement,
) -> Value {
    let mut interp = file
        .interpretation
        .clone()
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}));
    let obj = interp.as_object_mut().expect("object");
    obj.entry("path").or_insert_with(|| json!(file.file_path));
    obj.insert("success".into(), json!(true));
    obj.insert("media_type".into(), json!("tv"));
    obj.insert("season".into(), json!(placement.season));
    obj.insert("episodes".into(), json!(placement.episodes));
    obj.insert("placed_by_user".into(), json!(true));
    interp
}

/// POST /api/v1/admin/media-roots/files/place-episodes
pub async fn place_episodes(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<PlaceEpisodesRequest>,
) -> Response {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    if body.placements.is_empty() {
        return bad("No files to place");
    }
    if body
        .placements
        .iter()
        .any(|p| p.episodes.is_empty() || p.episodes.contains(&0))
    {
        return bad("Every file needs an episode, and episodes start at 1");
    }
    let file_ids: Vec<Uuid> = body.placements.iter().map(|p| p.file_id).collect();
    if file_ids.iter().collect::<HashSet<_>>().len() < file_ids.len() {
        return bad("A file can only be placed once");
    }
    if body.provider.is_empty() || body.provider_id.is_empty() || body.title.trim().is_empty() {
        return bad("Pick the show first");
    }
    if let Err(e) = body.extras.validate() {
        return bad(e);
    }

    let mut files = Vec::with_capacity(file_ids.len());
    for id in &file_ids {
        match media_root_files::get_by_id(&state.pool, *id).await {
            Ok(Some(f)) => files.push(f),
            Ok(None) => return (StatusCode::NOT_FOUND, format!("No file {id}")).into_response(),
            Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
        }
    }
    let mut root_ids: Vec<Uuid> = files.iter().map(|f| f.media_root_id).collect();
    root_ids.dedup();
    for root_id in root_ids {
        match media_roots::get_by_id(&state.pool, root_id).await {
            Ok(Some(r)) if r.media_type == "tv" => {}
            Ok(Some(_)) => return bad("Only files in a TV folder can be placed as episodes"),
            Ok(None) => return StatusCode::NOT_FOUND.into_response(),
            Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
        }
    }

    let mut candidate = json!({
        "provider": body.provider,
        "provider_id": body.provider_id,
        "title": body.title,
        "year": body.year,
        "confidence": 1.0,
    });
    body.extras.apply(&mut candidate);
    let placements: Vec<media_root_inbox::Placement> = files
        .iter()
        .zip(&body.placements)
        .map(|(f, p)| media_root_inbox::Placement {
            id: f.id,
            interpretation: placed_interpretation(f, p),
            candidates: media_root_files::build_confirmed_candidates(f, &candidate),
        })
        .collect();
    if let Err(e) = media_root_inbox::place(&state.pool, &placements).await {
        return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response();
    }
    let _ =
        search::batch_index_media_root_files(state.search.as_ref(), &state.pool, &file_ids).await;
    Json(json!({ "placed": placements.len() })).into_response()
}

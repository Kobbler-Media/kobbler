//! Working through a cast's open lines quickly: ranked guesses for who says
//! one, many answered at once, and many characters pooled or made generic.

use std::collections::{HashMap, HashSet};

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use super::book_cast::{fail, internal, vetting_cast};
use super::book_cast_voices::reseed;
use crate::book_cast::POOL_BELOW;
use crate::book_cast::rank;
use crate::request_auth::AuthUser;
use crate::state::AppState;
use kobbler_db::cast_rules::carry::same_name;
use kobbler_db::repositories::book_cast_triage as triage;
use kobbler_db::repositories::book_cast_triage::{Answer, Assignment};
use kobbler_db::repositories::book_cast_vetting as vetting;
use kobbler_db::repositories::book_cast_vetting::{LineRef, VettingCharacter};
use kobbler_db::repositories::{book_casts, ebook_segments};

const MOST_LINES: usize = 500;
const MOST_CHARACTERS: usize = 1000;

/// GET /api/v1/admin/books/{book_id}/cast/lines/{segment_index}/{span_start}/suggestions
pub async fn suggestions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((book_id, segment_index, span_start)): Path<(Uuid, i32, i32)>,
) -> Response {
    let cast = match vetting_cast(&state, &auth, book_id).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    let (segments, lines, characters) = match tokio::try_join!(
        ebook_segments::get_for_file(&state.pool, cast.book_file_id),
        book_casts::lines(&state.pool, book_id, None),
        vetting::characters(&state.pool, book_id),
    ) {
        Ok(v) => v,
        Err(e) => return internal(e),
    };
    let Some(chapter) = lines
        .iter()
        .find(|l| l.segment_index == segment_index && l.span_start == span_start)
        .map(|l| l.chapter_index)
    else {
        return fail(StatusCode::NOT_FOUND, "no such line");
    };
    let lines: Vec<_> = lines
        .into_iter()
        .filter(|l| l.chapter_index == chapter)
        .collect();
    let Some(at) = lines
        .iter()
        .position(|l| l.segment_index == segment_index && l.span_start == span_start)
    else {
        return fail(StatusCode::NOT_FOUND, "no such line");
    };
    let paragraph = segments
        .iter()
        .find(|s| s.segment_index == segment_index)
        .map_or("", |s| s.text.as_str());
    Json(json!({
        "suggestions": rank::suggest(&characters, &lines, at, paragraph),
        "exchange": rank::exchange(&characters, &lines, at),
    }))
    .into_response()
}

#[derive(Debug, Deserialize)]
pub struct Reopen {
    #[serde(default)]
    pub speaker: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AssignItem {
    pub segment_index: i32,
    pub span_start: i32,
    #[serde(default)]
    pub character_id: Option<Uuid>,
    #[serde(default)]
    pub not_speech: bool,
    #[serde(default)]
    pub new_name: Option<String>,
    #[serde(default)]
    pub reopen: Option<Reopen>,
}

#[derive(Debug, Deserialize)]
pub struct AssignRequest {
    pub lines: Vec<AssignItem>,
}

enum Target<'a> {
    Character(Uuid),
    NotSpeech,
    NewName(&'a str),
    Reopen(Option<String>),
    Narration,
}

fn target(item: &AssignItem) -> Result<Target<'_>, Response> {
    let new_name = item.new_name.as_deref().map(str::trim);
    let given = usize::from(item.character_id.is_some())
        + usize::from(item.not_speech)
        + usize::from(new_name.is_some())
        + usize::from(item.reopen.is_some());
    if given > 1 {
        return Err(fail(
            StatusCode::BAD_REQUEST,
            "give each line one answer: a character, not speech, a new name or reopen",
        ));
    }
    Ok(match (item.character_id, new_name, &item.reopen) {
        (Some(id), _, _) => Target::Character(id),
        (_, Some(""), _) => {
            return Err(fail(StatusCode::BAD_REQUEST, "the new name is empty"));
        }
        (_, Some(name), _) => Target::NewName(name),
        (_, _, Some(r)) => Target::Reopen(r.speaker.clone()),
        _ if item.not_speech => Target::NotSpeech,
        _ => Target::Narration,
    })
}

fn said_by(c: &VettingCharacter) -> Answer {
    if c.narrator {
        Answer::Narration
    } else {
        Answer::By {
            id: c.id,
            name: c.name.clone(),
        }
    }
}

/// POST /api/v1/admin/books/{book_id}/cast/lines/assign
///
/// Answers many lines at once, all or none. A new name already one of a
/// character's names goes to them; any other makes one new character.
pub async fn assign(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
    Json(req): Json<AssignRequest>,
) -> Response {
    let cast = match vetting_cast(&state, &auth, book_id).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    if req.lines.is_empty() || req.lines.len() > MOST_LINES {
        return fail(StatusCode::BAD_REQUEST, "answer 1 to 500 lines at once");
    }
    let targets = match req.lines.iter().map(target).collect::<Result<Vec<_>, _>>() {
        Ok(t) => t,
        Err(r) => return r,
    };
    let characters = match vetting::characters(&state.pool, book_id).await {
        Ok(c) => c,
        Err(e) => return internal(e),
    };
    let by_id: HashMap<Uuid, &VettingCharacter> = characters.iter().map(|c| (c.id, c)).collect();
    let mut new_names: Vec<String> = Vec::new();
    let mut assignments = Vec::with_capacity(targets.len());
    for (item, target) in req.lines.iter().zip(targets) {
        let answer = match target {
            Target::Character(id) => match by_id.get(&id) {
                Some(c) => said_by(c),
                None => return fail(StatusCode::NOT_FOUND, "no such character"),
            },
            Target::NotSpeech => Answer::NotSpeech,
            Target::Narration => Answer::Narration,
            Target::Reopen(speaker) => Answer::Reopen(speaker),
            Target::NewName(name) => {
                let known = characters.iter().find(|c| {
                    std::iter::once(&c.name)
                        .chain(&c.aliases)
                        .any(|n| same_name(n, name))
                });
                match known {
                    Some(c) => said_by(c),
                    None => Answer::New(
                        new_names
                            .iter()
                            .position(|n| same_name(n, name))
                            .unwrap_or_else(|| {
                                new_names.push(name.to_string());
                                new_names.len() - 1
                            }),
                    ),
                }
            }
        };
        assignments.push(Assignment {
            line: LineRef {
                segment_index: item.segment_index,
                span_start: item.span_start,
            },
            answer,
        });
    }
    match triage::assign(&state.pool, book_id, &assignments, &new_names, POOL_BELOW).await {
        Ok(Some(created)) => match reseed(&state, &cast).await {
            Ok(()) => Json(json!({
                "assigned": assignments.len(),
                "created": created
                    .iter()
                    .zip(&new_names)
                    .map(|(id, name)| json!({"id": id, "name": name}))
                    .collect::<Vec<_>>(),
            }))
            .into_response(),
            Err(r) => r,
        },
        Ok(None) => fail(StatusCode::NOT_FOUND, "no such line"),
        Err(e) => internal(e),
    }
}

#[derive(Debug, Deserialize)]
pub struct BulkPatch {
    pub ids: Vec<Uuid>,
    pub pooled: Option<bool>,
    pub generic: Option<bool>,
}

/// PATCH /api/v1/admin/books/{book_id}/cast/characters
///
/// `pooled` and `generic` for many characters at once, as the single
/// character PATCH sets them.
pub async fn update_characters(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
    Json(req): Json<BulkPatch>,
) -> Response {
    let cast = match vetting_cast(&state, &auth, book_id).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    if req.ids.is_empty() || req.ids.len() > MOST_CHARACTERS {
        return fail(
            StatusCode::BAD_REQUEST,
            "change 1 to 1000 characters at once",
        );
    }
    if req.pooled.is_none() && req.generic.is_none() {
        return fail(StatusCode::BAD_REQUEST, "set pooled or generic");
    }
    let characters = match vetting::characters(&state.pool, book_id).await {
        Ok(c) => c,
        Err(e) => return internal(e),
    };
    let wanted: HashSet<Uuid> = req.ids.iter().copied().collect();
    let found: Vec<&VettingCharacter> = characters
        .iter()
        .filter(|c| wanted.contains(&c.id))
        .collect();
    if found.len() < wanted.len() {
        return fail(StatusCode::NOT_FOUND, "no such character");
    }
    if found.iter().any(|c| c.narrator) && (req.pooled == Some(true) || req.generic == Some(true)) {
        return fail(
            StatusCode::BAD_REQUEST,
            "the narrator cannot be pooled or generic",
        );
    }
    let ids: Vec<Uuid> = wanted.into_iter().collect();
    if let Err(e) = triage::set_flags(
        &state.pool,
        book_id,
        &ids,
        req.generic,
        req.pooled,
        POOL_BELOW,
    )
    .await
    {
        return internal(e);
    }
    match reseed(&state, &cast).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(r) => r,
    }
}

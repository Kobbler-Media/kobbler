//! The background voices pooled speakers share, and which of them are on.

use std::collections::HashSet;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use super::book_cast::{fail, internal, vetting_cast};
use super::book_cast_voices::reseed;
use crate::request_auth::AuthUser;
use crate::state::AppState;
use kobbler_db::cast_rules::pool;
use kobbler_db::repositories::RepositoryError;
use kobbler_db::repositories::book_cast_pool;
use kobbler_db::repositories::book_cast_vetting as vetting;

async fn voices(state: &AppState, book_id: Uuid) -> Result<Value, RepositoryError> {
    let (off, presets, characters, voices) = tokio::try_join!(
        book_cast_pool::pool_off(&state.pool, book_id),
        book_cast_pool::cast_presets(&state.pool, book_id),
        vetting::characters(&state.pool, book_id),
        vetting::voices(&state.pool, book_id),
    )?;
    let pooled: HashSet<Uuid> = characters
        .iter()
        .filter(|c| c.pooled && !c.narrator)
        .map(|c| c.id)
        .collect();
    let buckets: Vec<Value> = pool::all()
        .map(|bucket| {
            let name = pool::preset_name(bucket);
            let preset = presets.iter().find(|p| p.name == name);
            let speakers: HashSet<Uuid> = voices
                .iter()
                .filter(|v| {
                    pooled.contains(&v.character_id)
                        && preset.is_some_and(|p| v.preset_id == Some(p.id))
                })
                .map(|v| v.character_id)
                .collect();
            let key = pool::key(bucket);
            json!({
                "on": !off.contains(&key),
                "key": key,
                "gender": bucket.0,
                "age": bucket.1,
                "name": name,
                "description": pool::description(bucket),
                "preset_id": preset.map(|p| p.id),
                "has_clip": preset.is_some_and(|p| p.has_clip),
                "speakers": speakers.len(),
            })
        })
        .collect();
    Ok(json!({"voices": buckets}))
}

/// GET /api/v1/admin/books/{book_id}/cast/pool
pub async fn get(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
) -> Response {
    if let Err(r) = vetting_cast(&state, &auth, book_id).await {
        return r;
    }
    match voices(&state, book_id).await {
        Ok(v) => Json(v).into_response(),
        Err(e) => internal(e),
    }
}

#[derive(Debug, Deserialize)]
pub struct PoolChange {
    pub off: Vec<String>,
}

/// PUT /api/v1/admin/books/{book_id}/cast/pool — the buckets to turn off;
/// their speakers move to the nearest voice still on.
pub async fn put(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
    Json(req): Json<PoolChange>,
) -> Response {
    let cast = match vetting_cast(&state, &auth, book_id).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    let mut off: Vec<String> = Vec::new();
    for key in &req.off {
        let Some(bucket) = pool::parse(key) else {
            return fail(StatusCode::BAD_REQUEST, "no such pool voice");
        };
        let key = pool::key(bucket);
        if !off.contains(&key) {
            off.push(key);
        }
    }
    if off.len() == pool::all().count() {
        return fail(StatusCode::BAD_REQUEST, "keep at least one pool voice on");
    }
    if let Err(e) = book_cast_pool::set_pool_off(&state.pool, book_id, &off).await {
        return internal(e);
    }
    if let Err(r) = reseed(&state, &cast).await {
        return r;
    }
    match voices(&state, book_id).await {
        Ok(v) => Json(v).into_response(),
        Err(e) => internal(e),
    }
}

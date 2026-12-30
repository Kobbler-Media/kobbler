//! Prewarms kept in Postgres so the ones a restart interrupts are opened again under the
//! ids their viewers hold.

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tracing::{info, warn};
use uuid::Uuid;

use super::store::{PER_USER, Prewarm};
use super::{Opening, open_warm};
use crate::playback::debrid_open;
use crate::playback::debrid_stream::StreamResolveBody;
use crate::state::AppState;
use kobbler_db::repositories::stream_prewarms;

#[derive(Clone, Serialize, Deserialize)]
struct Recipe {
    option: Value,
    body: StreamResolveBody,
    /// Clients cannot name it, so the body leaves it out.
    episode: Option<nats_jobs::StreamEpisode>,
    untouched_for_secs: u64,
}

#[derive(Clone)]
pub(crate) struct Interrupted {
    id: Uuid,
    pub user_id: Uuid,
    title: String,
    recipe: Recipe,
    created_at: Instant,
}

pub(super) async fn save(state: &AppState, prewarm: &Prewarm) {
    let mut body = prewarm.body.clone();
    // Named by the resolve, so a file already on disk opens without asking kobload.
    body.release_key = prewarm.row.release_key.clone();
    body.file_id = prewarm.row.file_id;
    let recipe = Recipe {
        option: prewarm.option.clone(),
        episode: body.episode,
        body,
        untouched_for_secs: prewarm.untouched_for.as_secs(),
    };
    let saved = match serde_json::to_value(&recipe) {
        Ok(json) => stream_prewarms::save(
            &state.pool,
            prewarm.id,
            prewarm.user_id,
            &prewarm.title,
            &json,
        )
        .await
        .map_err(|e| e.to_string()),
        Err(e) => Err(e.to_string()),
    };
    if let Err(e) = saved {
        warn!(prewarm_id = %prewarm.id, error = %e, "prewarm will not survive a restart");
    }
}

pub(super) fn save_touch(state: &AppState, id: Uuid) {
    let pool = state.pool.clone();
    tokio::spawn(async move {
        if let Err(e) = stream_prewarms::touch(&pool, id).await {
            warn!(prewarm_id = %id, error = %e, "failed to save prewarm touch");
        }
    });
}

pub(super) async fn forget(state: &AppState, id: Uuid) {
    if let Err(e) = stream_prewarms::delete(&state.pool, id).await {
        warn!(prewarm_id = %id, error = %e, "failed to delete prewarm row");
    }
}

/// Take up the prewarms the last run left. They are known before this returns and opened
/// in the background; a claim that comes first opens its own.
pub async fn resume_interrupted(state: &AppState) {
    let stored = match stream_prewarms::all(&state.pool).await {
        Ok(stored) => stored,
        Err(e) => {
            warn!(error = %e, "failed to read interrupted prewarms");
            return;
        }
    };
    for row in stored {
        let recipe = serde_json::from_value::<Recipe>(row.request)
            .inspect_err(|e| warn!(prewarm_id = %row.id, error = %e, "unreadable prewarm row"))
            .ok()
            .filter(|r| row.untouched_secs <= r.untouched_for_secs as f64);
        let Some(mut recipe) = recipe else {
            forget(state, row.id).await;
            continue;
        };
        recipe.body.episode = recipe.episode;
        let now = Instant::now();
        let age = Duration::try_from_secs_f64(row.age_secs).unwrap_or_default();
        state.stream_prewarms.interrupted.insert(
            row.id,
            Interrupted {
                id: row.id,
                user_id: row.user_id,
                title: row.title,
                recipe,
                created_at: now.checked_sub(age).unwrap_or(now),
            },
        );
        let state = state.clone();
        tokio::spawn(async move { reopen(&state, row.id).await });
    }
}

pub(super) async fn reopen(state: &AppState, id: Uuid) {
    let Some((user_id, title)) = state
        .stream_prewarms
        .interrupted
        .get(&id)
        .map(|p| (p.user_id, p.title.clone()))
    else {
        return;
    };
    let lock = state.stream_prewarms.title_lock(user_id, &title);
    let _guard = lock.lock().await;
    reopen_title(state, user_id, &title).await;
}

/// The caller holds the title's lock.
pub(super) async fn reopen_title(state: &AppState, user_id: Uuid, title: &str) {
    let Some(interrupted) = state
        .stream_prewarms
        .interrupted
        .iter()
        .find(|p| p.user_id == user_id && p.title == title)
        .map(|p| p.clone())
    else {
        return;
    };
    let Interrupted {
        id,
        recipe,
        created_at,
        ..
    } = interrupted;
    // Whatever the viewer has warmed since the restart is wanted more.
    let room = state.stream_prewarms.warm_for_user(user_id).len() < PER_USER;
    let reopened = room
        && open_warm(
            state,
            Opening {
                id,
                user_id,
                title: title.to_string(),
                option: recipe.option,
                body: recipe.body,
                untouched_for: Duration::from_secs(recipe.untouched_for_secs),
                created_at,
            },
        )
        .await
        .is_some();
    if !reopened {
        info!(prewarm_id = %id, title, "interrupted prewarm not opened again");
        forget(state, id).await;
    }
    state.stream_prewarms.interrupted.remove(&id);
}

pub(super) async fn reopen_release(state: &AppState, release_key: &str) {
    let id = state
        .stream_prewarms
        .interrupted
        .iter()
        .find(|p| {
            let body = &p.recipe.body;
            debrid_open::release_key(body.release_key.as_deref(), body.file_id).as_deref()
                == Some(release_key)
        })
        .map(|p| p.id);
    if let Some(id) = id {
        reopen(state, id).await;
    }
}

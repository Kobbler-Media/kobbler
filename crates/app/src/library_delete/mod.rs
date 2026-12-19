//! Removing a title from the library, with or without its files.
//!
//! Files go before records: a file that will not delete keeps its title in the library,
//! where the space it holds can still be seen, instead of becoming an orphan on disk.

pub mod audiobook;
mod book;
mod files;
mod folders;
mod movie;
mod show;

use serde::Serialize;
use uuid::Uuid;

use crate::state::AppState;
use kobbler_db::repositories::storage_usage::LibraryKind;

pub use book::is_stored_by_kobbler;
pub use files::forget_episode_files;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileFate {
    Delete,
    /// Left on disk and ignored by scans, so the title does not come back.
    Keep,
}

#[derive(Debug, Clone, Copy, Default, Serialize)]
pub struct Reclaimed {
    pub files: usize,
    /// Space the disk got back: a file hardlinked elsewhere counts for nothing.
    pub bytes: u64,
}

#[derive(Debug)]
pub enum Outcome {
    Deleted(Reclaimed),
    NotFound,
    /// Some files would not delete, so the title is still in the library.
    Stuck {
        title: String,
        reason: String,
        reclaimed: Reclaimed,
    },
}

pub async fn delete_title(
    state: &AppState,
    user_id: Uuid,
    kind: LibraryKind,
    id: Uuid,
    fate: FileFate,
) -> kobbler_db::repositories::Result<Outcome> {
    // On a task of its own because a dropped request cancels its handler, which would leave
    // a title whose files are gone.
    let state = state.clone();
    let deletion = tokio::spawn(async move {
        match kind {
            LibraryKind::Movie => movie::delete(&state, user_id, id, fate).await,
            LibraryKind::Show => show::delete(&state, user_id, id, fate).await,
            LibraryKind::Book => book::delete(&state, user_id, id, fate).await,
        }
    });
    deletion
        .await
        .unwrap_or_else(|e| std::panic::resume_unwind(e.into_panic()))
}

async fn record_deleted(state: &AppState, user_id: Uuid, entity_type: &str, id: Uuid, title: &str) {
    kobbler_acquire::activity::record_activity(
        &state.pool,
        "deleted",
        Some(entity_type),
        Some(id),
        title,
        None,
        None,
        None,
        Some(user_id),
    )
    .await;
}

/// Watchlist rows are polymorphic, so nothing cascades them.
async fn forget_watchlist(state: &AppState, media_type: &str, id: Uuid) {
    if let Err(e) =
        kobbler_db::repositories::watchlist::remove_for_media(&state.pool, media_type, id).await
    {
        tracing::warn!(error = %e, media_type, %id, "failed to clear watchlist rows for deleted title");
    }
}

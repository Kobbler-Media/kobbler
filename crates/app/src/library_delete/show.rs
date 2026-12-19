use uuid::Uuid;

use super::{FileFate, Outcome, files, forget_watchlist, record_deleted};
use crate::state::AppState;
use kobbler_acquire::wanted::episode_sync;
use kobbler_core::events::LibraryEvent;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{RepositoryError, Result, tv_episode_files, tv_episodes, tv_shows};

pub async fn delete(state: &AppState, user_id: Uuid, id: Uuid, fate: FileFate) -> Result<Outcome> {
    let Some(show) = tv_shows::get(&state.pool, id).await? else {
        return Ok(Outcome::NotFound);
    };
    let rows = tv_episode_files::list_paths_by_show(&state.pool, id).await?;
    let paths: Vec<String> = rows.iter().map(|f| f.file_path.clone()).collect();

    let mut unlinked = files::remove(state, &paths, fate).await?;
    if let Some(reason) = unlinked.failure() {
        let gone: Vec<Uuid> = rows
            .iter()
            .filter(|r| unlinked.gone.contains(&r.file_path))
            .map(|r| r.id)
            .collect();
        tv_episode_files::delete_many(&state.pool, &gone).await?;
        let _ = state.library_events.send(LibraryEvent::tv_show_updated(id));
        return Ok(Outcome::Stuck {
            title: show.title,
            reason,
            reclaimed: unlinked.reclaimed,
        });
    }

    let file_ids: Vec<Uuid> = rows.iter().map(|f| f.id).collect();
    let patterns = tv_episodes::pattern_sources(&state.pool, &[id], &[]).await?;
    // The cascade from the show takes the junction rows but leaves the files' own.
    let mut tx = state.pool.begin().await.map_err(RepositoryError::from)?;
    tv_episode_files::delete_many(&mut *tx, &file_ids).await?;
    tv_shows::delete(&mut *tx, id).await?;
    tx.commit().await.map_err(RepositoryError::from)?;
    episode_sync::drop_patterns(state.nats.publisher(), patterns).await;

    unlinked.reclaimed.bytes += files::settle(state, LibraryKind::Show, &paths, fate).await?;
    forget_watchlist(state, "show", id).await;
    files::forget_episode_files(&state.config.storage_root, &file_ids).await;

    record_deleted(state, user_id, "show", id, &show.title).await;
    let _ = state.library_events.send(LibraryEvent::tv_show_updated(id));
    Ok(Outcome::Deleted(unlinked.reclaimed))
}

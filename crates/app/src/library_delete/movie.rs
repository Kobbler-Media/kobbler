use uuid::Uuid;

use super::{FileFate, Outcome, files, forget_watchlist, record_deleted};
use crate::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{Result, movie_files, movies};
use kobbler_media::media_cache::episode_cache::MediaKind;

pub async fn delete(state: &AppState, user_id: Uuid, id: Uuid, fate: FileFate) -> Result<Outcome> {
    let Some(movie) = movies::get(&state.pool, id).await? else {
        return Ok(Outcome::NotFound);
    };
    let rows = movie_files::list_by_movie(&state.pool, id).await?;
    let paths: Vec<String> = rows.iter().map(|f| f.file_path.clone()).collect();

    let mut unlinked = files::remove(state, &paths, fate).await?;
    if let Some(reason) = unlinked.failure() {
        for row in rows.iter().filter(|r| unlinked.gone.contains(&r.file_path)) {
            movie_files::delete(&state.pool, row.id).await?;
        }
        let _ = state.library_events.send(LibraryEvent::movie_updated(id));
        return Ok(Outcome::Stuck {
            title: movie.title,
            reason,
            reclaimed: unlinked.reclaimed,
        });
    }

    movies::delete(&state.pool, id).await?;
    kobbler_acquire::wanted::movie_sync::drop_pattern(state.nats.publisher(), id).await;
    unlinked.reclaimed.bytes += files::settle(state, LibraryKind::Movie, &paths, fate).await?;
    forget_watchlist(state, "movie", id).await;

    let storage_root = &state.config.storage_root;
    let file_ids: Vec<Uuid> = rows.iter().map(|f| f.id).collect();
    files::forget_analysis(storage_root, MediaKind::Movie { movie_id: id }).await;
    files::forget_derived(storage_root, &file_ids).await;

    record_deleted(state, user_id, "movie", id, &movie.title).await;
    let _ = state.library_events.send(LibraryEvent::movie_updated(id));
    Ok(Outcome::Deleted(unlinked.reclaimed))
}

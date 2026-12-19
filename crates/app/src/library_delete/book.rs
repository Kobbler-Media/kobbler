use std::path::{Path, PathBuf};

use uuid::Uuid;

use super::{FileFate, Outcome, files, record_deleted};
use crate::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{
    RepositoryError, Result, audiobook_files, authors, book_files, books, entitlements,
    reading_states, shelf_items,
};

/// Whether any of the book's files live in Kobbler's own storage, where the orphan sweep
/// removes them once the book is gone: they cannot outlive it.
pub async fn is_stored_by_kobbler(state: &AppState, id: Uuid) -> Result<bool> {
    let own = Path::new(&state.config.storage_root).join("books");
    Ok(book_files::list_disk_files(&state.pool, id)
        .await?
        .iter()
        .chain(&audiobook_files::list_disk_files(&state.pool, id).await?)
        .any(|f| Path::new(&f.file_path).starts_with(&own)))
}

pub async fn delete(state: &AppState, user_id: Uuid, id: Uuid, fate: FileFate) -> Result<Outcome> {
    let Some(book) = books::get_wanted_state(&state.pool, id).await? else {
        return Ok(Outcome::NotFound);
    };
    let ebooks = book_files::list_disk_files(&state.pool, id).await?;
    let audio = audiobook_files::list_disk_files(&state.pool, id).await?;
    let mut paths: Vec<String> = ebooks
        .iter()
        .chain(&audio)
        .flat_map(|f| f.paths().map(str::to_string))
        .collect();
    let shared = book_files::list_paths_used_by_others(&state.pool, id, &paths).await?;
    paths.retain(|path| !shared.contains(path));

    let mut unlinked = files::remove(state, &paths, fate).await?;
    if let Some(reason) = unlinked.failure() {
        for file in ebooks
            .iter()
            .filter(|f| unlinked.gone.contains(&f.file_path))
        {
            book_files::delete(&state.pool, file.id).await?;
        }
        for file in audio
            .iter()
            .filter(|f| unlinked.gone.contains(&f.file_path))
        {
            audiobook_files::delete(&state.pool, file.id).await?;
        }
        let _ = state
            .library_events
            .send(LibraryEvent::library_updated(Some(id)));
        return Ok(Outcome::Stuck {
            title: book.title,
            reason,
            reclaimed: unlinked.reclaimed,
        });
    }

    if kobbler_acquire::wanted::want_sync::is_active(&book.want_status) {
        kobbler_acquire::wanted::book_source::delete_book_patterns(state.nats.publisher(), id)
            .await;
    }

    let mut tx = state.pool.begin().await.map_err(RepositoryError::from)?;
    shelf_items::delete_by_book(&mut *tx, id).await?;
    entitlements::delete_by_book(&mut *tx, id).await?;
    reading_states::delete_by_book(&mut *tx, id).await?;
    authors::clear_book_authors(&mut *tx, id).await?;
    book_files::delete_by_book(&mut *tx, id).await?;
    books::delete(&mut *tx, id).await?;
    tx.commit().await.map_err(RepositoryError::from)?;

    unlinked.reclaimed.bytes += files::settle(state, LibraryKind::Book, &paths, fate).await?;

    let cover = PathBuf::from("data/covers").join(format!("{id}.jpg"));
    if let Err(e) = tokio::fs::remove_file(&cover).await
        && e.kind() != std::io::ErrorKind::NotFound
    {
        tracing::warn!(error = %e, book_id = %id, "failed to delete cover file");
    }

    record_deleted(state, user_id, "book", id, &book.title).await;
    let _ = state
        .library_events
        .send(LibraryEvent::library_updated(Some(id)));
    Ok(Outcome::Deleted(unlinked.reclaimed))
}

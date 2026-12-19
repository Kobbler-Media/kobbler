use uuid::Uuid;

use super::{FileFate, files, folders};
use crate::state::AppState;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{
    RepositoryError, Result, audiobook_files, audiobook_replace, book_files,
};

/// Takes a book's audiobook off disk and out of the library while the book
/// stays. `Some` names what would not delete: those tracks stay, and the
/// rest go as they would have.
pub async fn remove(state: &AppState, book_id: Uuid) -> Result<Option<String>> {
    let audio = audiobook_files::list_disk_files(&state.pool, book_id).await?;
    let mut paths: Vec<String> = audio
        .iter()
        .flat_map(|f| f.paths().map(str::to_string))
        .collect();
    let shared = book_files::list_paths_used_by_others(&state.pool, book_id, &paths).await?;
    paths.retain(|path| !shared.contains(path));

    let unlinked = files::remove(state, &paths, FileFate::Delete).await?;
    if let Some(reason) = unlinked.failure() {
        for file in audio
            .iter()
            .filter(|f| unlinked.gone.contains(&f.file_path))
        {
            audiobook_files::delete(&state.pool, file.id).await?;
        }
        return Ok(Some(reason));
    }

    let mut tx = state.pool.begin().await.map_err(RepositoryError::from)?;
    audiobook_replace::places_to_book_time(&mut tx, book_id).await?;
    audiobook_files::delete_by_book(&mut *tx, book_id).await?;
    tx.commit().await.map_err(RepositoryError::from)?;

    folders::remove(state, LibraryKind::Book, &paths).await?;
    let ids: Vec<Uuid> = audio.iter().map(|f| f.id).collect();
    files::forget_derived(&state.config.storage_root, &ids).await;
    Ok(None)
}

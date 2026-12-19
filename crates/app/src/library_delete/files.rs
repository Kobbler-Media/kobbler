use std::collections::HashSet;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use uuid::Uuid;

use super::{FileFate, Reclaimed, folders};
use crate::state::AppState;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{Result, media_root_files, media_roots};
use kobbler_media::media_cache::episode_cache;
use kobbler_media::media_cache::episode_cache::MediaKind;

#[derive(Default)]
pub struct Unlinked {
    pub gone: HashSet<String>,
    pub reclaimed: Reclaimed,
    failures: Vec<String>,
}

impl Unlinked {
    pub fn failure(&self) -> Option<String> {
        let first = self.failures.first()?;
        Some(match self.failures.len() {
            1 => first.clone(),
            n => format!("{first} (and {} more)", n - 1),
        })
    }
}

/// Takes the files off disk when they are to go, along with what the scanner knows of them.
pub async fn remove(state: &AppState, paths: &[String], fate: FileFate) -> Result<Unlinked> {
    let mut result = Unlinked::default();
    if fate == FileFate::Keep {
        return Ok(result);
    }
    let offline = offline_roots(state).await?;
    for path in paths {
        if offline.iter().any(|root| Path::new(path).starts_with(root)) {
            result
                .failures
                .push(format!("{path}: its storage is offline"));
            continue;
        }
        let freed = match tokio::fs::symlink_metadata(path).await {
            Ok(meta) if meta.nlink() <= 1 => meta.len(),
            _ => 0,
        };
        match tokio::fs::remove_file(path).await {
            Ok(()) => {
                result.reclaimed.files += 1;
                result.reclaimed.bytes += freed;
                result.gone.insert(path.clone());
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                result.gone.insert(path.clone());
            }
            Err(e) => {
                tracing::warn!(error = %e, %path, "failed to delete library file");
                result.failures.push(format!("{path}: {e}"));
            }
        }
    }
    let gone: Vec<String> = result.gone.iter().cloned().collect();
    for id in media_root_files::delete_by_paths(&state.pool, &gone).await? {
        if let Err(e) = state.search.delete_media_root_file(id).await {
            tracing::warn!(error = %e, file_id = %id, "failed to drop deleted file from search");
        }
    }
    Ok(result)
}

/// The media roots that are missing or empty, as an unmounted share is. Every file under one
/// reads as already deleted.
async fn offline_roots(state: &AppState) -> Result<Vec<String>> {
    let mut offline = Vec::new();
    for root in media_roots::list_all(&state.pool).await? {
        let has_entries = match tokio::fs::read_dir(&root.path).await {
            Ok(mut entries) => matches!(entries.next_entry().await, Ok(Some(_))),
            Err(_) => false,
        };
        if !has_entries {
            offline.push(root.path);
        }
    }
    Ok(offline)
}

/// Once the title is gone: a kept file must not be matched back into it, and the folder of
/// deleted ones goes too. Returns the bytes that freed.
pub async fn settle(
    state: &AppState,
    kind: LibraryKind,
    paths: &[String],
    fate: FileFate,
) -> Result<u64> {
    match fate {
        FileFate::Keep => {
            media_root_files::ignore_by_paths(&state.pool, paths).await?;
            Ok(0)
        }
        FileFate::Delete => folders::remove(state, kind, paths).await,
    }
}

/// Drops what was made from a set of video files. Best-effort: one failure must not strand
/// the rest.
pub async fn forget_derived(storage_root: &str, file_ids: &[Uuid]) {
    for &file_id in file_ids {
        kobbler_db::repositories::cleanup_thumbnail_dir(storage_root, file_id).await;
        if let Err(e) = kobbler_media::media_cache::remove_per_file(storage_root, file_id).await {
            tracing::warn!(error = %e, %file_id, "failed to remove per-file media_cache");
        }
    }
}

pub async fn forget_analysis(storage_root: &str, kind: MediaKind) {
    if let Err(e) = episode_cache::remove(storage_root, &kind).await {
        tracing::warn!(error = %e, ?kind, "failed to remove episode_cache");
    }
}

pub async fn forget_episode_files(storage_root: &str, file_ids: &[Uuid]) {
    for &file_id in file_ids {
        forget_analysis(storage_root, MediaKind::TvFile { file_id }).await;
    }
    forget_derived(storage_root, file_ids).await;
}

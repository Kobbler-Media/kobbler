//! Deleting and moving scanned files on disk, for someone sorting a media root by hand.
//!
//! Only files waiting to be sorted: one a title uses is managed from that title. Nothing
//! here leaves the media root, through `..` or a symlink, or overwrites a file.

use kobbler_db::repositories::media_root_files::{self, MediaRootFileRow};
use kobbler_db::repositories::media_roots;
use kobbler_search::search::{SearchBackend, batch_index_media_root_files};
use nix::errno::Errno;
use nix::fcntl::{AT_FDCWD, RenameFlags, renameat2};
use serde::Serialize;
use sqlx::PgPool;
use std::io;
use std::path::{Component, Path, PathBuf};
use uuid::Uuid;

#[derive(Debug, thiserror::Error)]
pub enum DiskError {
    #[error("No such file")]
    NotFound,
    #[error("This file belongs to a title. Remove it there.")]
    InUse,
    #[error("This file is outside its media folder")]
    Outside,
    #[error("A file with this name is already there")]
    Exists,
    #[error("The folder must be inside the media folder")]
    BadFolder,
    #[error("{0}")]
    Io(#[from] io::Error),
    #[error("{0}")]
    Db(#[from] kobbler_db::repositories::RepositoryError),
}

impl From<sqlx::Error> for DiskError {
    fn from(e: sqlx::Error) -> Self {
        Self::Db(e.into())
    }
}

#[derive(Debug, Serialize)]
pub struct FileFailure {
    pub id: Uuid,
    pub error: String,
}

/// The folder below the media root that a person typed, "" for its top.
pub fn relative_folder(directory: &str) -> Result<PathBuf, DiskError> {
    let folder = Path::new(directory.trim());
    let inside = folder
        .components()
        .all(|c| matches!(c, Component::Normal(_)));
    match inside && !directory.contains('\0') {
        true => Ok(folder.to_path_buf()),
        false => Err(DiskError::BadFolder),
    }
}

/// `path` with every symlink followed must still be in `root`. Parts that do not exist yet
/// cannot be symlinks.
fn stays_inside(root: &Path, path: &Path) -> Result<(), DiskError> {
    let real_root = root.canonicalize()?;
    let existing = path
        .ancestors()
        .find(|p| p.symlink_metadata().is_ok())
        .ok_or(DiskError::Outside)?;
    match path.starts_with(root) && existing.canonicalize()?.starts_with(&real_root) {
        true => Ok(()),
        false => Err(DiskError::Outside),
    }
}

struct Waiting {
    row: MediaRootFileRow,
    root: PathBuf,
    path: PathBuf,
}

/// The file, if it is waiting to be sorted and really inside its media root.
async fn waiting(pool: &PgPool, id: Uuid) -> Result<Waiting, DiskError> {
    let row = media_root_files::get_by_id(pool, id)
        .await?
        .ok_or(DiskError::NotFound)?;
    let root = media_roots::get_by_id(pool, row.media_root_id)
        .await?
        .ok_or(DiskError::NotFound)?;
    if row.match_status == "added"
        || media_root_files::is_used_by_title(pool, &row.file_path).await?
    {
        return Err(DiskError::InUse);
    }
    let (root, path) = (PathBuf::from(root.path), PathBuf::from(&row.file_path));
    let folder = path.parent().ok_or(DiskError::Outside)?;
    let plain = path.components().all(|c| c != Component::ParentDir);
    if !plain {
        return Err(DiskError::Outside);
    }
    // The file's own symlink is not followed: removing or renaming it touches only the link.
    stays_inside(&root, folder)?;
    Ok(Waiting { row, root, path })
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, DiskError> + Send + 'static,
) -> Result<T, DiskError> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(io::Error::other)?
}

async fn delete_one(pool: &PgPool, search: &dyn SearchBackend, id: Uuid) -> Result<(), DiskError> {
    let Waiting { path, .. } = waiting(pool, id).await?;
    let mut tx = pool.begin().await?;
    if !media_root_files::delete_waiting(&mut *tx, id).await? {
        return Err(DiskError::InUse);
    }
    blocking(move || match std::fs::remove_file(&path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    })
    .await?;
    tx.commit().await?;
    if let Err(e) = search.delete_media_root_file(id).await {
        tracing::warn!(file_id = %id, error = %e, "Deleted file is still in the search index");
    }
    Ok(())
}

/// Renames without ever replacing what is at `to`.
fn rename_new(from: &Path, to: &Path) -> Result<(), DiskError> {
    match renameat2(AT_FDCWD, from, AT_FDCWD, to, RenameFlags::RENAME_NOREPLACE) {
        Ok(()) => Ok(()),
        Err(Errno::EEXIST) => Err(DiskError::Exists),
        // Network shares do not all have the flag.
        Err(Errno::EINVAL | Errno::ENOSYS | Errno::EOPNOTSUPP) => {
            if to.symlink_metadata().is_ok() {
                return Err(DiskError::Exists);
            }
            Ok(std::fs::rename(from, to)?)
        }
        Err(e) => Err(io::Error::from(e).into()),
    }
}

async fn move_one(pool: &PgPool, id: Uuid, folder: &Path) -> Result<(), DiskError> {
    let Waiting { row, root, path } = waiting(pool, id).await?;
    let target_folder = root.join(folder);
    let target = target_folder.join(&row.file_name);
    if target == path {
        return Ok(());
    }
    {
        let (root, folder) = (root.clone(), target_folder.clone());
        blocking(move || {
            stays_inside(&root, &folder)?;
            std::fs::create_dir_all(&folder)?;
            stays_inside(&root, &folder)
        })
        .await?;
    }
    // The row moves first and commits last, so a watcher that sees the new path before this
    // ends waits for the row rather than adding a second one.
    let mut tx = pool.begin().await?;
    let moved = media_root_files::move_waiting(&mut *tx, id, &target.to_string_lossy()).await?;
    match moved {
        media_root_files::Moved::Done => {}
        media_root_files::Moved::NotWaiting => return Err(DiskError::InUse),
        media_root_files::Moved::PathTaken => return Err(DiskError::Exists),
    }
    blocking(move || rename_new(&path, &target)).await?;
    tx.commit().await?;
    Ok(())
}

/// Deletes each file from disk and forgets it. One that cannot be deleted does not stop the rest.
pub async fn delete(
    pool: &PgPool,
    search: &dyn SearchBackend,
    ids: &[Uuid],
) -> (usize, Vec<FileFailure>) {
    let mut failed = Vec::new();
    for &id in ids {
        if let Err(e) = delete_one(pool, search, id).await {
            failed.push(FileFailure {
                id,
                error: e.to_string(),
            });
        }
    }
    (ids.len() - failed.len(), failed)
}

/// Moves each file to `folder` below its own media root, keeping its match.
pub async fn move_to(
    pool: &PgPool,
    search: &dyn SearchBackend,
    ids: &[Uuid],
    folder: &Path,
) -> (usize, Vec<FileFailure>) {
    let mut failed = Vec::new();
    for &id in ids {
        if let Err(e) = move_one(pool, id, folder).await {
            failed.push(FileFailure {
                id,
                error: e.to_string(),
            });
        }
    }
    if let Err(e) = batch_index_media_root_files(search, pool, ids).await {
        tracing::warn!(error = %e, "Moved files keep their old path in the search index");
    }
    (ids.len() - failed.len(), failed)
}

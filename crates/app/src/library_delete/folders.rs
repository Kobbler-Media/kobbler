//! Clearing away the folder a deleted title lived in.

use std::collections::BTreeSet;
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;

use regex::Regex;

use crate::state::AppState;
use kobbler_db::repositories::storage_usage::LibraryKind;
use kobbler_db::repositories::{Result, media_root_files, media_roots};
use kobbler_media::file_types::{AUDIOBOOK_EXTENSIONS, EBOOK_EXTENSIONS};

static SEASON_FOLDER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^((season|series|s)[ ._-]*\d+.*|specials?|\d{1,4})$").expect("valid regex")
});
static DISC_FOLDER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^(cd|disc|disk)[ ._-]*\d+$").expect("valid regex"));

/// Removes the folders of a title whose files and records are already gone, and any parents
/// that leaves empty. A folder something else of the library's is in stays. Returns the bytes
/// freed. Best-effort: the title itself is deleted either way.
pub async fn remove(state: &AppState, kind: LibraryKind, paths: &[String]) -> Result<u64> {
    let roots: Vec<PathBuf> = media_roots::list_all(&state.pool)
        .await?
        .into_iter()
        .map(|r| PathBuf::from(r.path))
        .collect();
    let folders: BTreeSet<(PathBuf, PathBuf)> = paths
        .iter()
        .filter_map(|path| title_folder(kind, Path::new(path), &roots))
        .collect();

    let mut freed = 0;
    for (root, folder) in folders {
        if roots.iter().any(|r| r.starts_with(&folder)) {
            continue;
        }
        let walked = folder.clone();
        let Ok(Ok(contents)) = tokio::task::spawn_blocking(move || list_files(&walked)).await
        else {
            continue;
        };
        if is_in_use(state, kind, &folder, &contents).await? {
            tracing::info!(folder = %folder.display(), "left a deleted title's folder: it is in use");
            continue;
        }
        if let Err(e) = tokio::fs::remove_dir_all(&folder).await {
            tracing::warn!(error = %e, folder = %folder.display(), "failed to remove a deleted title's folder");
            continue;
        }
        freed += contents.iter().map(|f| f.bytes).sum::<u64>();
        forget_scanned(state, &folder).await?;
        remove_empty_parents(&root, &folder).await;
    }
    Ok(freed)
}

/// The folder that is the title's own, with the media root it is strictly inside of.
fn title_folder(kind: LibraryKind, path: &Path, roots: &[PathBuf]) -> Option<(PathBuf, PathBuf)> {
    if path.components().any(|c| c == Component::ParentDir) {
        return None;
    }
    let root = roots
        .iter()
        .filter(|r| path.starts_with(r))
        .max_by_key(|r| r.components().count())?;
    let mut folder = path.parent()?;
    while let Some(parent) = folder.parent()
        && parent != root
        && folder != root
        && is_part_of_title(kind, folder)
    {
        folder = parent;
    }
    (folder != root).then(|| (root.clone(), folder.to_path_buf()))
}

fn is_part_of_title(kind: LibraryKind, folder: &Path) -> bool {
    let name = folder.file_name().unwrap_or_default().to_string_lossy();
    match kind {
        LibraryKind::Movie => false,
        LibraryKind::Show => SEASON_FOLDER.is_match(&name),
        LibraryKind::Book => DISC_FOLDER.is_match(&name),
    }
}

struct FoundFile {
    path: PathBuf,
    bytes: u64,
}

fn list_files(folder: &Path) -> std::io::Result<Vec<FoundFile>> {
    let mut found = Vec::new();
    let mut pending = vec![folder.to_path_buf()];
    while let Some(dir) = pending.pop() {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let meta = entry.metadata()?;
            if meta.is_dir() {
                pending.push(entry.path());
            } else {
                found.push(FoundFile {
                    path: entry.path(),
                    bytes: if meta.nlink() <= 1 { meta.len() } else { 0 },
                });
            }
        }
    }
    Ok(found)
}

async fn is_in_use(
    state: &AppState,
    kind: LibraryKind,
    folder: &Path,
    contents: &[FoundFile],
) -> Result<bool> {
    if media_root_files::folder_is_in_use(&state.pool, &prefix(folder)).await? {
        return Ok(true);
    }
    // A book can sit straight in its author's folder, beside one no scan has seen yet.
    if kind != LibraryKind::Book {
        return Ok(false);
    }
    let books: Vec<String> = contents
        .iter()
        .filter(|f| is_book_file(&f.path))
        .map(|f| f.path.to_string_lossy().to_string())
        .collect();
    Ok(media_root_files::count_known(&state.pool, &books).await? < books.len() as i64)
}

fn is_book_file(path: &Path) -> bool {
    let ext = path.extension().unwrap_or_default().to_string_lossy();
    let ext = ext.to_lowercase();
    EBOOK_EXTENSIONS.contains(&ext.as_str()) || AUDIOBOOK_EXTENSIONS.contains(&ext.as_str())
}

fn prefix(folder: &Path) -> String {
    format!("{}/", folder.to_string_lossy())
}

async fn forget_scanned(state: &AppState, folder: &Path) -> Result<()> {
    for id in media_root_files::delete_under(&state.pool, &prefix(folder)).await? {
        if let Err(e) = state.search.delete_media_root_file(id).await {
            tracing::warn!(error = %e, file_id = %id, "failed to drop deleted file from search");
        }
    }
    Ok(())
}

async fn remove_empty_parents(root: &Path, folder: &Path) {
    let mut dir = folder.parent();
    while let Some(parent) = dir
        && parent != root
        && parent.starts_with(root)
    {
        // Refused unless empty.
        if tokio::fs::remove_dir(parent).await.is_err() {
            return;
        }
        dir = parent.parent();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_title_folder_is_never_a_root_or_outside_one() {
        let roots = [PathBuf::from("/m/TV"), PathBuf::from("/m/TV/Kids")];
        for (kind, path, expected) in [
            (
                LibraryKind::Show,
                "/m/TV/Show/Season 01/a.mkv",
                Some("/m/TV/Show"),
            ),
            (
                LibraryKind::Show,
                "/m/TV/Show/Specials/a.mkv",
                Some("/m/TV/Show"),
            ),
            (
                LibraryKind::Show,
                "/m/TV/Show/2024/a.mkv",
                Some("/m/TV/Show"),
            ),
            (LibraryKind::Show, "/m/TV/Show/a.mkv", Some("/m/TV/Show")),
            (
                LibraryKind::Show,
                "/m/TV/Show/Season 2/Finale/a.mkv",
                Some("/m/TV/Show/Season 2/Finale"),
            ),
            (LibraryKind::Show, "/m/TV/24/a.mkv", Some("/m/TV/24")),
            (
                LibraryKind::Show,
                "/m/TV/Kids/Show/S1/a.mkv",
                Some("/m/TV/Kids/Show"),
            ),
            (LibraryKind::Show, "/m/TV/Kids/a.mkv", None),
            (LibraryKind::Show, "/m/TV/a.mkv", None),
            (LibraryKind::Show, "/elsewhere/Show/a.mkv", None),
            (LibraryKind::Show, "/m/TV/Show/../../x/a.mkv", None),
            (
                LibraryKind::Movie,
                "/m/TV/Set/300/a.mkv",
                Some("/m/TV/Set/300"),
            ),
            (
                LibraryKind::Book,
                "/m/TV/Author/Book/CD 2/a.mp3",
                Some("/m/TV/Author/Book"),
            ),
        ] {
            let found = title_folder(kind, Path::new(path), &roots).map(|(_, folder)| folder);
            assert_eq!(found, expected.map(PathBuf::from), "{path}");
        }
    }
}

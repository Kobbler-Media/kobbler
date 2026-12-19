//! Deletes cached debrid files.

use kobbler_db::repositories::debrid_cache_files as cache_files;
use tracing::warn;

/// Remove the cached video file, its probe sidecar, and its sibling
/// `<file>.media_cache/` dir produced by `debrid_process`. Returns `true` iff the
/// video file was removed (or was already absent); logs and continues past any
/// sidecar or sibling-dir failures because those are best-effort cleanup.
pub async fn remove_cache_entry(file_path: &str) -> bool {
    let path = std::path::Path::new(file_path);
    if let Err(e) = tokio::fs::remove_file(path).await
        && e.kind() != std::io::ErrorKind::NotFound
    {
        warn!(path = %file_path, error = %e, "Failed to delete debrid cache file");
        return false;
    }
    // The sidecar carries probe results for *this* file. Left behind, it is
    // trusted verbatim if the same release is downloaded again later.
    let sidecar = crate::playback::debrid_stream::probe_sidecar_path(path);
    if let Err(e) = tokio::fs::remove_file(&sidecar).await
        && e.kind() != std::io::ErrorKind::NotFound
    {
        warn!(path = %sidecar.display(), error = %e, "Failed to delete probe sidecar");
    }
    let sibling = kobbler_media::media_cache::debrid_file_cache_dir(path);
    if let Err(e) = tokio::fs::remove_dir_all(&sibling).await
        && e.kind() != std::io::ErrorKind::NotFound
    {
        warn!(path = %sibling.display(), error = %e, "Failed to prune sibling media_cache dir");
    }
    true
}

pub async fn evict(pool: &sqlx::PgPool, file: &cache_files::CachedFile) -> bool {
    if !remove_cache_entry(&file.file_path).await {
        return false;
    }
    if let Err(e) = cache_files::forget(pool, &file.file_path).await {
        warn!(path = %file.file_path, error = %e, "Failed to forget evicted cache file");
    }
    true
}

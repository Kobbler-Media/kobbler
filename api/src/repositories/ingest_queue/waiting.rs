//! Books sent in that still need a decision: approve, fix or reject. The list's
//! "waiting" filter, its rows and the library stats badge all count them this way.

use super::Result;
use std::collections::HashSet;
use std::path::Path;

pub const WAITING: [&str; 2] = ["pending", "error"];

/// The statuses a list filter stands for: "waiting" is every status in [`WAITING`].
pub fn statuses(filter: &str) -> Vec<String> {
    if filter == "waiting" {
        WAITING.iter().map(|s| s.to_string()).collect()
    } else {
        vec![filter.to_string()]
    }
}

/// One row per book: the formats of one file (same folder, same name) share a key.
pub fn group_key(file_path: &str) -> String {
    let path = Path::new(file_path);
    let dir = path
        .parent()
        .map(|p| p.to_string_lossy())
        .unwrap_or_default();
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy())
        .unwrap_or_default();
    format!("{dir}|{stem}")
}

pub async fn count_waiting_groups(pool: &sqlx::PgPool) -> Result<i64> {
    let paths = sqlx::query_scalar!(
        "SELECT bis.file_path FROM books b
         JOIN book_ingest_source bis ON bis.book_id = b.id
         WHERE b.ingest_status = ANY($1)",
        &WAITING.map(String::from)
    )
    .fetch_all(pool)
    .await?;
    Ok(paths
        .iter()
        .map(|p| group_key(p))
        .collect::<HashSet<_>>()
        .len() as i64)
}

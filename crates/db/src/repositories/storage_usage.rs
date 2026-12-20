//! How much disk a library title uses, how old its files are and when it was last watched.
//!
//! A scanned video's size and date live on its `media_root_files` row: `movie_files` and
//! `tv_episode_files` carry a size only for downloads, and their `created_at` is the day the
//! library was imported.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use sqlx::{Executor, Postgres, Row};
use time::OffsetDateTime;
use uuid::Uuid;

use super::Result;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LibraryKind {
    Movie,
    /// Sports leagues are shows too.
    Show,
    Book,
}

impl LibraryKind {
    /// One `(title_id, size_bytes, file_date, last_watched)` row per title that has files and matches
    /// `titles`, a predicate such as `= ANY($1)`. Grouping a set is far cheaper than looking
    /// each title's files up in turn. `file_date` is the newest file's, so a show still
    /// gaining episodes never reads as old.
    fn usage_sql(self, titles: &str, watched_by: Option<Uuid>) -> String {
        let files = match self {
            Self::Movie => format!(
                "SELECT f.movie_id AS title_id,
                        COALESCE(r.file_size, f.file_size) AS bytes,
                        COALESCE(r.file_mtime, f.created_at) AS dated
                 FROM movie_files f
                 LEFT JOIN media_root_files r ON r.file_path = f.file_path
                 WHERE f.available AND f.movie_id {titles}"
            ),
            // DISTINCT because a file holding several episodes is linked once for each.
            Self::Show => format!(
                "SELECT linked.title_id,
                        COALESCE(r.file_size, f.file_size) AS bytes,
                        COALESCE(r.file_mtime, f.created_at) AS dated
                 FROM (
                     SELECT DISTINCT sn.show_id AS title_id, fe.episode_file_id
                     FROM tv_seasons sn
                     JOIN tv_episodes ep ON ep.season_id = sn.id
                     JOIN tv_episode_file_episodes fe ON fe.episode_id = ep.id
                     WHERE sn.show_id {titles}
                 ) linked
                 JOIN tv_episode_files f ON f.id = linked.episode_file_id
                 LEFT JOIN media_root_files r ON r.file_path = f.file_path
                 WHERE f.available"
            ),
            Self::Book => format!(
                "SELECT f.book_id AS title_id,
                        f.size_bytes AS bytes,
                        COALESCE(r.file_mtime, f.source_mtime, f.added_at) AS dated
                 FROM book_files f
                 LEFT JOIN media_root_files r
                        ON r.file_path = COALESCE(f.source_path, f.file_path)
                 WHERE f.available AND f.book_id {titles}
                 UNION ALL
                 SELECT f.book_id,
                        f.file_size,
                        COALESCE(r.file_mtime, f.source_mtime, f.added_at)
                 FROM audiobook_files f
                 LEFT JOIN media_root_files r
                        ON r.file_path = COALESCE(f.source_path, f.file_path)
                 WHERE f.available AND f.book_id {titles}"
            ),
        };
        let watches = self.watches_sql(titles, watched_by);
        format!(
            "SELECT stored.title_id, stored.size_bytes, stored.file_date, watches.last_watched
             FROM (
                 SELECT title_id, SUM(bytes)::bigint AS size_bytes, MAX(dated) AS file_date
                 FROM ({files}) files
                 GROUP BY title_id
             ) stored
             LEFT JOIN ({watches}) watches ON watches.title_id = stored.title_id"
        )
    }

    /// When each title was last watched or read, at all or only by `watched_by`.
    fn watches_sql(self, titles: &str, watched_by: Option<Uuid>) -> String {
        let by = |user_col: &str| match watched_by {
            Some(user) => format!(" AND {user_col} = '{user}'::uuid"),
            None => String::new(),
        };
        match self {
            Self::Movie => format!(
                "SELECT ws.movie_id AS title_id,
                        MAX(COALESCE(ws.watched_at, ws.updated_at)) AS last_watched
                 FROM movie_watch_states ws
                 WHERE (ws.watched OR ws.position_seconds > 0) AND ws.movie_id {titles}{}
                 GROUP BY ws.movie_id",
                by("ws.user_id")
            ),
            Self::Show => format!(
                "SELECT sn.show_id AS title_id,
                        MAX(COALESCE(ws.watched_at, ws.updated_at)) AS last_watched
                 FROM tv_seasons sn
                 JOIN tv_episodes ep ON ep.season_id = sn.id
                 JOIN tv_watch_states ws ON ws.episode_id = ep.id
                 WHERE (ws.watched OR ws.position_seconds > 0) AND sn.show_id {titles}{}
                 GROUP BY sn.show_id",
                by("ws.user_id")
            ),
            Self::Book => format!(
                "SELECT title_id, MAX(read_at) AS last_watched
                 FROM (
                     SELECT d.book_id AS title_id, d.reading_status_updated_at AS read_at
                     FROM user_book_data d
                     WHERE d.reading_status IN ('reading', 'finished') AND d.book_id {titles}{}
                     UNION ALL
                     SELECT rs.book_id, rb.last_modified_at
                     FROM reading_states rs
                     JOIN reading_bookmark rb ON rb.reading_state_id = rs.id
                     WHERE rb.progress_percent > 0 AND rs.book_id {titles}{}
                 ) reads
                 GROUP BY title_id",
                by("d.user_id"),
                by("rs.user_id")
            ),
        }
    }

    /// Joins each title's usage to a list query. `candidates` selects the ids being listed.
    pub fn usage_join(self, id_col: &str, candidates: &str, watched_by: Option<Uuid>) -> String {
        let usage = self.usage_sql(&format!("IN ({candidates})"), watched_by);
        format!(" LEFT JOIN ({usage}) usage ON usage.title_id = {id_col}")
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
pub struct StorageUsage {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<i64>,
    #[serde(
        default,
        with = "time::serde::rfc3339::option",
        skip_serializing_if = "Option::is_none"
    )]
    pub file_date: Option<OffsetDateTime>,
    #[serde(
        default,
        with = "time::serde::rfc3339::option",
        skip_serializing_if = "Option::is_none"
    )]
    pub last_watched: Option<OffsetDateTime>,
}

/// A title without files has no entry.
pub async fn for_titles<'e, E>(
    exec: E,
    kind: LibraryKind,
    ids: &[Uuid],
    watched_by: Option<Uuid>,
) -> Result<HashMap<Uuid, StorageUsage>>
where
    E: Executor<'e, Database = Postgres>,
{
    let sql = kind.usage_sql("= ANY($1)", watched_by);
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql))
        .bind(ids)
        .fetch_all(exec)
        .await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let usage = StorageUsage {
                size_bytes: r.get("size_bytes"),
                file_date: r.get("file_date"),
                last_watched: r.get("last_watched"),
            };
            (r.get("title_id"), usage)
        })
        .collect())
}

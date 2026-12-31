//! Shared "do we already have this?" lookups, keyed by provider id.
//!
//! Discover rows and provider search results both need to route an owned title
//! straight to its library page instead of the provider preview page.

use std::collections::{HashMap, HashSet};

use serde::Serialize;
use uuid::Uuid;

use crate::repositories::ACTIVE_WANT_STATUSES;

/// Library presence for one provider result.
///
/// `is_in_library` means "we hold a file" for movies but only "the show exists"
/// for TV; `id` is set whenever a row exists at all, including merely wanted
/// titles with nothing downloaded. Route on `id`, badge on `is_in_library`.
#[derive(Debug, Clone, Serialize)]
pub struct LibraryStatus {
    pub id: Uuid,
    pub want_status: Option<String>,
    pub is_in_library: Option<bool>,
}

pub async fn batch_movie_status(
    pool: &sqlx::PgPool,
    tmdb_ids: &[String],
) -> HashMap<String, LibraryStatus> {
    if tmdb_ids.is_empty() {
        return HashMap::new();
    }

    let rows = sqlx::query(
        "SELECT id, identifiers->>'tmdb_id' AS tmdb_id, want_status,
                EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id) AS is_in_library
         FROM movies WHERE identifiers->>'tmdb_id' = ANY($1)",
    )
    .bind(tmdb_ids)
    .fetch_all(pool)
    .await;

    match rows {
        Ok(rows) => {
            use sqlx::Row;
            rows.into_iter()
                .filter_map(|r| {
                    let tmdb_id: Option<String> = r.get("tmdb_id");
                    let tmdb_id = tmdb_id?;
                    Some((
                        tmdb_id,
                        LibraryStatus {
                            id: r.get("id"),
                            want_status: r.get("want_status"),
                            is_in_library: r.get("is_in_library"),
                        },
                    ))
                })
                .collect()
        }
        Err(e) => {
            tracing::warn!("Failed to batch lookup movies: {e}");
            HashMap::new()
        }
    }
}

/// Which of these TMDB titles there is a file of, as `(media_type, tmdb_id)`. A show counts from
/// its first episode.
pub async fn titles_on_disk(
    pool: &sqlx::PgPool,
    movie_ids: &[String],
    show_ids: &[String],
) -> sqlx::Result<HashSet<(String, String)>> {
    let rows = sqlx::query!(
        r#"SELECT 'movie' AS "media_type!", m.identifiers->>'tmdb_id' AS "tmdb_id!"
           FROM movies m
           WHERE m.identifiers->>'tmdb_id' = ANY($1)
             AND EXISTS (SELECT 1 FROM movie_files f WHERE f.movie_id = m.id AND f.available)
           UNION
           SELECT 'tv', s.identifiers->>'tmdb_id'
           FROM tv_shows s
           WHERE s.identifiers->>'tmdb_id' = ANY($2)
             AND EXISTS (
                 SELECT 1 FROM tv_seasons se
                 JOIN tv_episodes e ON e.season_id = se.id
                 JOIN tv_episode_file_episodes fe ON fe.episode_id = e.id
                 JOIN tv_episode_files f ON f.id = fe.episode_file_id AND f.available
                 WHERE se.show_id = s.id
             )"#,
        movie_ids,
        show_ids,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| (r.media_type, r.tmdb_id))
        .collect())
}

/// Which of these TMDB titles are wanted, as `(media_type, tmdb_id)`. A show counts from its
/// first wanted episode, or once new ones are to be wanted as they come.
pub async fn titles_wanted(
    pool: &sqlx::PgPool,
    movie_ids: &[String],
    show_ids: &[String],
) -> sqlx::Result<HashSet<(String, String)>> {
    let active: Vec<String> = ACTIVE_WANT_STATUSES.iter().map(|s| s.to_string()).collect();
    let rows = sqlx::query!(
        r#"SELECT 'movie' AS "media_type!", m.identifiers->>'tmdb_id' AS "tmdb_id!"
           FROM movies m
           WHERE m.identifiers->>'tmdb_id' = ANY($1) AND m.want_status = ANY($3)
           UNION
           SELECT 'tv', s.identifiers->>'tmdb_id'
           FROM tv_shows s
           WHERE s.identifiers->>'tmdb_id' = ANY($2)
             AND (s.auto_want_mode <> 'none' OR EXISTS (
                 SELECT 1 FROM tv_seasons se
                 JOIN tv_episodes e ON e.season_id = se.id
                 WHERE se.show_id = s.id AND e.want_status = ANY($3)
             ))"#,
        movie_ids,
        show_ids,
        &active,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| (r.media_type, r.tmdb_id))
        .collect())
}

pub async fn batch_tv_status(
    pool: &sqlx::PgPool,
    tmdb_ids: &[String],
) -> HashMap<String, LibraryStatus> {
    batch_show_status(pool, "tmdb_id", tmdb_ids).await
}

pub async fn batch_league_status(
    pool: &sqlx::PgPool,
    thesportsdb_ids: &[String],
) -> HashMap<String, LibraryStatus> {
    batch_show_status(pool, "thesportsdb", thesportsdb_ids).await
}

async fn batch_show_status(
    pool: &sqlx::PgPool,
    id_key: &str,
    ids: &[String],
) -> HashMap<String, LibraryStatus> {
    if ids.is_empty() {
        return HashMap::new();
    }

    let rows = sqlx::query(
        "SELECT id, identifiers->>$2 AS provider_id, auto_want_mode
         FROM tv_shows WHERE identifiers->>$2 = ANY($1)",
    )
    .bind(ids)
    .bind(id_key)
    .fetch_all(pool)
    .await;

    match rows {
        Ok(rows) => {
            use sqlx::Row;
            rows.into_iter()
                .filter_map(|r| {
                    let provider_id: Option<String> = r.get("provider_id");
                    let provider_id = provider_id?;
                    let mode: String = r.get("auto_want_mode");
                    let want = (mode != "none").then(|| "wanted".to_string());
                    Some((
                        provider_id,
                        LibraryStatus {
                            id: r.get("id"),
                            want_status: want,
                            is_in_library: Some(true),
                        },
                    ))
                })
                .collect()
        }
        Err(e) => {
            tracing::warn!("Failed to batch lookup TV shows: {e}");
            HashMap::new()
        }
    }
}

/// Audnexus ids are ASINs, which books also carry under `asin` from other sources.
fn book_identifier_keys(provider: &str) -> Vec<String> {
    let mut keys = vec![provider.to_string()];
    if provider == kobbler_core::http::services::AUDNEXUS.id {
        keys.push("asin".to_string());
    }
    keys
}

pub async fn book_status(
    pool: &sqlx::PgPool,
    provider: &str,
    external_id: &str,
) -> Option<LibraryStatus> {
    batch_book_status(pool, provider, &[external_id.to_string()])
        .await
        .remove(external_id)
}

/// Keyed by the provider's id. Of two books with the same one, the book with a file answers.
pub async fn batch_book_status(
    pool: &sqlx::PgPool,
    provider: &str,
    external_ids: &[String],
) -> HashMap<String, LibraryStatus> {
    let rows = sqlx::query!(
        r#"
        SELECT DISTINCT ON (1) b.identifiers->>k.key AS "external_id!", b.id, b.want_status,
               (EXISTS (SELECT 1 FROM book_files bf WHERE bf.book_id = b.id)
                OR EXISTS (SELECT 1 FROM audiobook_files af WHERE af.book_id = b.id)) AS "is_in_library!"
        FROM books b
        CROSS JOIN unnest($1::text[]) AS k(key)
        WHERE b.ingest_status IS NULL AND b.identifiers->>k.key = ANY($2)
        ORDER BY 1, 4 DESC, b.created_at ASC
        "#,
        &book_identifier_keys(provider),
        external_ids,
    )
    .fetch_all(pool)
    .await;

    match rows {
        Ok(rows) => rows
            .into_iter()
            .map(|r| {
                (
                    r.external_id,
                    LibraryStatus {
                        id: r.id,
                        want_status: Some(r.want_status),
                        is_in_library: Some(r.is_in_library),
                    },
                )
            })
            .collect(),
        Err(e) => {
            tracing::warn!("Failed to look up {provider} books in the library: {e}");
            HashMap::new()
        }
    }
}

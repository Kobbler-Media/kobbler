//! Shared "do we already have this?" lookups, keyed by provider id.
//!
//! Discover rows and provider search results both need to route an owned title
//! straight to its library page instead of the provider preview page.

use std::collections::HashMap;

use serde::Serialize;
use uuid::Uuid;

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
    if provider == kobbler_core::http::provider_ids::AUDNEXUS {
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

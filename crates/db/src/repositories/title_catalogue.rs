use sqlx::{Executor, Postgres};

use super::Result;

/// A title known from TMDB's export or Hardcover's most-read list, in the library or not.
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct CatalogueTitle {
    /// `movie`, `tv` or `book`.
    pub media_type: String,
    pub provider_id: i32,
    pub title: String,
    pub author: Option<String>,
    /// A TMDB path for films and shows, a URL for books.
    pub art: Option<String>,
    pub year: Option<i32>,
}

/// Titles, and books by an author, with a word starting `query`; each medium's best known
/// first, up to `limit` of each.
///
/// Repeats the trigram indexes' expressions verbatim, and is planned against each query's own
/// pattern, for the reasons [`super::search_suggestions::suggest`] gives.
pub async fn find<'e, E>(
    exec: E,
    query: &str,
    media_types: &[String],
    limit: i64,
) -> Result<Vec<CatalogueTitle>>
where
    E: Executor<'e, Database = Postgres>,
{
    let escaped = query
        .trim()
        .to_lowercase()
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    if escaped.is_empty() {
        return Ok(Vec::new());
    }
    let rows = sqlx::query_as::<_, CatalogueTitle>(
        r#"
        SELECT media_type, provider_id, title, author, art, year
        FROM (
            SELECT t.media_type, t.tmdb_id AS provider_id,
                   COALESCE(t.title, t.original_title) AS title, NULL::text AS author,
                   t.poster_path AS art, t.year,
                   row_number() OVER (PARTITION BY t.media_type ORDER BY t.popularity DESC) AS place
            FROM tmdb_titles t
            WHERE t.media_type = ANY($3)
              AND (lower(COALESCE(t.title || ' ', '') || t.original_title) LIKE $1
                   OR lower(COALESCE(t.title || ' ', '') || t.original_title) LIKE $2)
            UNION ALL
            SELECT 'book', h.hardcover_id, h.title, h.author, h.cover_url, h.year,
                   row_number() OVER (ORDER BY h.users_count DESC)
            FROM hardcover_titles h
            WHERE 'book' = ANY($3)
              AND (lower(h.title) LIKE $1 OR lower(h.title) LIKE $2
                   OR lower(h.author) LIKE $1 OR lower(h.author) LIKE $2)
        ) found
        WHERE place <= $4
        ORDER BY media_type, place
        "#,
    )
    .bind(format!("{escaped}%"))
    .bind(format!("% {escaped}%"))
    .bind(media_types)
    .bind(limit)
    .persistent(false)
    .fetch_all(exec)
    .await?;
    Ok(rows)
}

//! How many titles of a library list each genre and status holds, for drill-down filters.

use serde::Serialize;
use sqlx::{PgPool, Row};

/// A facet value and how many titles carry it under the current filters.
#[derive(Debug, Clone, Serialize)]
pub struct FacetBucket {
    pub value: String,
    pub count: usize,
}

/// `status` carries the list's status-like facet: `want_status` for books and movies, the
/// show's own status for TV.
#[derive(Debug, Clone, Default, Serialize)]
pub struct LibraryFacets {
    pub genres: Vec<FacetBucket>,
    pub status: Vec<FacetBucket>,
}

/// A `WHERE` clause the caller wrote, with the request values it binds as `$1..$n`.
pub struct Scope {
    pub sql: String,
    pub params: Vec<String>,
}

/// Each facet is counted without its own filter, so the other choices in it keep their counts.
pub(super) async fn count(
    pool: &PgPool,
    table: &'static str,
    status_column: &'static str,
    without_genre: Scope,
    without_status: Scope,
) -> Result<LibraryFacets, sqlx::Error> {
    let genres = format!(
        "SELECT g AS value, COUNT(*) AS count FROM {table}, unnest({table}.genres) g
         WHERE {} GROUP BY g ORDER BY count DESC, g",
        without_genre.sql
    );
    let status = format!(
        "SELECT {status_column} AS value, COUNT(*) AS count FROM {table}
         WHERE {status_column} IS NOT NULL AND {} GROUP BY 1 ORDER BY count DESC, 1",
        without_status.sql
    );
    let (genres, status) = tokio::try_join!(
        buckets(pool, genres, &without_genre.params),
        buckets(pool, status, &without_status.params),
    )?;
    Ok(LibraryFacets { genres, status })
}

async fn buckets(
    pool: &PgPool,
    sql: String,
    params: &[String],
) -> Result<Vec<FacetBucket>, sqlx::Error> {
    let mut query = sqlx::query(sqlx::AssertSqlSafe(sql));
    for param in params {
        query = query.bind(param);
    }
    let rows = query.fetch_all(pool).await?;
    Ok(rows
        .iter()
        .map(|r| FacetBucket {
            value: r.get("value"),
            count: r.get::<i64, _>("count") as usize,
        })
        .collect())
}

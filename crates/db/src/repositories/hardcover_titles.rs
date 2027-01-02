use serde::Deserialize;
use sqlx::PgPool;
use time::OffsetDateTime;

use super::Result;

pub struct SyncState {
    pub attempted_at: Option<OffsetDateTime>,
    pub synced_at: Option<OffsetDateTime>,
}

pub async fn sync_state(pool: &PgPool) -> Result<SyncState> {
    let row = sqlx::query_as!(
        SyncState,
        "SELECT attempted_at, synced_at FROM hardcover_title_syncs"
    )
    .fetch_optional(pool)
    .await?;
    Ok(row.unwrap_or(SyncState {
        attempted_at: None,
        synced_at: None,
    }))
}

pub async fn mark_attempted(pool: &PgPool) -> Result<()> {
    sqlx::query!(
        "INSERT INTO hardcover_title_syncs (attempted_at) VALUES (NOW())
         ON CONFLICT (singleton) DO UPDATE SET attempted_at = EXCLUDED.attempted_at"
    )
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn book_provider_jobs_running(pool: &PgPool, job_types: &[&str]) -> Result<bool> {
    let job_types: Vec<String> = job_types.iter().map(|t| t.to_string()).collect();
    Ok(sqlx::query_scalar!(
        r#"SELECT EXISTS (
               SELECT 1 FROM job_status
               WHERE status IN ('running', 'retrying') AND job_type = ANY($1)
           ) AS "running!""#,
        &job_types,
    )
    .fetch_one(pool)
    .await?)
}

/// Swaps the whole set in one transaction, so suggestions never see a half-loaded list.
pub async fn replace(pool: &PgPool, titles: &[MostReadTitle]) -> Result<()> {
    let ids: Vec<i32> = titles.iter().map(|t| t.id).collect();
    let names: Vec<String> = titles.iter().map(|t| t.title.clone()).collect();
    let authors: Vec<Option<String>> = titles.iter().map(|t| t.author.clone()).collect();
    let users: Vec<i32> = titles.iter().map(|t| t.users_count).collect();
    let covers: Vec<Option<String>> = titles.iter().map(|t| t.cover_url.clone()).collect();
    let years: Vec<Option<i32>> = titles.iter().map(|t| t.year).collect();

    let mut tx = pool.begin().await?;
    sqlx::query!("DELETE FROM hardcover_titles")
        .execute(&mut *tx)
        .await?;
    sqlx::query!(
        r#"
        INSERT INTO hardcover_titles (hardcover_id, title, author, users_count, cover_url, year)
        SELECT * FROM UNNEST($1::int[], $2::text[], $3::text[], $4::int[], $5::text[], $6::int[])
        ON CONFLICT (hardcover_id) DO NOTHING
        "#,
        &ids,
        &names,
        &authors as &[Option<String>],
        &users,
        &covers as &[Option<String>],
        &years as &[Option<i32>],
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO hardcover_title_syncs (synced_at) VALUES (NOW())
         ON CONFLICT (singleton) DO UPDATE SET synced_at = EXCLUDED.synced_at"
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

#[derive(Debug, Clone, PartialEq)]
pub struct MostReadTitle {
    pub id: i32,
    pub title: String,
    pub author: Option<String>,
    pub users_count: i32,
    pub cover_url: Option<String>,
    pub year: Option<i32>,
}

impl MostReadTitle {
    /// A null contribution is how Hardcover marks the plain author on most books.
    pub fn from_book(book: MostReadBook) -> Option<Self> {
        let title = book.title?.trim().to_string();
        if title.is_empty() {
            return None;
        }
        let author = book
            .contributions
            .into_iter()
            .find(|c| {
                c.contribution
                    .as_deref()
                    .is_none_or(|role| role == "Author")
            })
            .and_then(|c| c.author)
            .map(|a| a.name.trim().to_string())
            .filter(|name| !name.is_empty());
        Some(Self {
            id: book.id,
            title,
            author,
            users_count: book.users_count.unwrap_or(0),
            cover_url: book.image.and_then(|i| i.url),
            year: book.release_year,
        })
    }
}

#[derive(Debug, Deserialize)]
pub struct MostReadBook {
    id: i32,
    title: Option<String>,
    users_count: Option<i32>,
    image: Option<MostReadImage>,
    release_year: Option<i32>,
    #[serde(default)]
    contributions: Vec<MostReadContribution>,
}

#[derive(Debug, Deserialize)]
pub struct MostReadImage {
    url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct MostReadContribution {
    contribution: Option<String>,
    author: Option<MostReadAuthor>,
}

#[derive(Debug, Deserialize)]
pub struct MostReadAuthor {
    name: String,
}

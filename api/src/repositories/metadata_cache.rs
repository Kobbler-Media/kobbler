//! Metadata cache repository operations.

use super::Result;
use serde_json::Value;
use sqlx::{Executor, Postgres};
use time::OffsetDateTime;
use uuid::Uuid;

/// Get cached results for a provider and query (returns raw JSON).
pub async fn get<'e, E>(exec: E, provider_type: &str, query_key: &str) -> Result<Option<Value>>
where
    E: Executor<'e, Database = Postgres>,
{
    let response: Option<Value> = sqlx::query_scalar!(
        r#"
        SELECT response
        FROM metadata_cache
        WHERE provider_type = $1 AND query_key = $2 AND expires_at > NOW()
        "#,
        provider_type,
        query_key,
    )
    .fetch_optional(exec)
    .await?;

    Ok(response)
}

/// An expired response that can still be revalidated with its validator.
pub async fn get_revalidatable<'e, E>(
    exec: E,
    provider_type: &str,
    query_key: &str,
) -> Result<Option<(Value, String)>>
where
    E: Executor<'e, Database = Postgres>,
{
    let row = sqlx::query!(
        r#"
        SELECT response, etag AS "etag!"
        FROM metadata_cache
        WHERE provider_type = $1 AND query_key = $2 AND etag IS NOT NULL
        "#,
        provider_type,
        query_key,
    )
    .fetch_optional(exec)
    .await?;

    Ok(row.map(|r| (r.response, r.etag)))
}

/// Store a response with the validator the provider sent for it.
pub async fn set_with_etag<'e, E>(
    exec: E,
    provider_type: &str,
    query_key: &str,
    response: &Value,
    expires_at: OffsetDateTime,
    etag: Option<&str>,
) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        r#"
        INSERT INTO metadata_cache (id, provider_type, query_key, response, expires_at, etag)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (provider_type, query_key)
        DO UPDATE SET response = $4, expires_at = $5, etag = $6
        "#,
        Uuid::new_v4(),
        provider_type,
        query_key,
        response,
        expires_at,
        etag,
    )
    .execute(exec)
    .await?;

    Ok(())
}

/// The provider confirmed the held response is unchanged: keep it for another term.
pub async fn extend<'e, E>(
    exec: E,
    provider_type: &str,
    query_key: &str,
    expires_at: OffsetDateTime,
) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        "UPDATE metadata_cache SET expires_at = $3 WHERE provider_type = $1 AND query_key = $2",
        provider_type,
        query_key,
        expires_at,
    )
    .execute(exec)
    .await?;

    Ok(())
}

/// Store results in cache (upserts).
pub async fn set<'e, E>(
    exec: E,
    provider_type: &str,
    query_key: &str,
    response: &Value,
    expires_at: OffsetDateTime,
) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    let id = Uuid::new_v4();
    sqlx::query!(
        r#"
        INSERT INTO metadata_cache (id, provider_type, query_key, response, expires_at)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (provider_type, query_key)
        DO UPDATE SET response = $4, expires_at = $5, etag = NULL
        "#,
        id,
        provider_type,
        query_key,
        response,
        expires_at,
    )
    .execute(exec)
    .await?;

    Ok(())
}

/// Clean up expired cache entries.
pub async fn cleanup_expired<'e, E>(exec: E) -> Result<u64>
where
    E: Executor<'e, Database = Postgres>,
{
    // A response with a validator outlives its expiry: revalidating it costs the
    // provider a 304 instead of the whole body.
    let result = sqlx::query!(
        "DELETE FROM metadata_cache
         WHERE expires_at < NOW() - CASE WHEN etag IS NULL THEN INTERVAL '0' ELSE INTERVAL '90 days' END"
    )
        .execute(exec)
        .await?;

    Ok(result.rows_affected())
}

/// Delete cache entries matching a provider type and key prefix.
pub async fn delete_by_prefix<'e, E>(exec: E, provider_type: &str, key_prefix: &str) -> Result<u64>
where
    E: Executor<'e, Database = Postgres>,
{
    let pattern = format!("{key_prefix}%");
    let result = sqlx::query!(
        "DELETE FROM metadata_cache WHERE provider_type = $1 AND query_key LIKE $2",
        provider_type,
        pattern,
    )
    .execute(exec)
    .await?;
    Ok(result.rows_affected())
}

pub async fn get_many<'e, E>(
    exec: E,
    provider_type: &str,
    query_keys: &[String],
) -> Result<Vec<(String, Value)>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        r#"
        SELECT query_key, response
        FROM metadata_cache
        WHERE provider_type = $1 AND query_key = ANY($2) AND expires_at > NOW()
        "#,
        provider_type,
        query_keys,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| (r.query_key, r.response))
        .collect())
}

/// Load all non-expired cache entries for a given provider type.
pub async fn list_by_provider<'e, E>(exec: E, provider_type: &str) -> Result<Vec<(String, Value)>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows: Vec<(String, Value)> = sqlx::query_as(
        "SELECT query_key, response FROM metadata_cache WHERE provider_type = $1 AND expires_at > NOW() ORDER BY query_key",
    )
    .bind(provider_type)
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Delete all metadata cache entries.
pub async fn delete_all<'e, E>(exec: E) -> Result<u64>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query!("DELETE FROM metadata_cache")
        .execute(exec)
        .await?;
    Ok(result.rows_affected())
}

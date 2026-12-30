use super::Result;
use sqlx::{Executor, Postgres};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct StoredPrewarm {
    pub id: Uuid,
    pub user_id: Uuid,
    pub title: String,
    pub request: serde_json::Value,
    pub age_secs: f64,
    pub untouched_secs: f64,
}

pub async fn save<'e, E>(
    exec: E,
    id: Uuid,
    user_id: Uuid,
    title: &str,
    request: &serde_json::Value,
) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        "INSERT INTO stream_prewarms (id, user_id, title, request) VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET request = EXCLUDED.request, touched_at = NOW()",
        id,
        user_id,
        title,
        request,
    )
    .execute(exec)
    .await?;
    Ok(())
}

pub async fn touch<'e, E>(exec: E, id: Uuid) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        "UPDATE stream_prewarms SET touched_at = NOW() WHERE id = $1",
        id
    )
    .execute(exec)
    .await?;
    Ok(())
}

pub async fn delete<'e, E>(exec: E, id: Uuid) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!("DELETE FROM stream_prewarms WHERE id = $1", id)
        .execute(exec)
        .await?;
    Ok(())
}

pub async fn all<'e, E>(exec: E) -> Result<Vec<StoredPrewarm>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_as!(
        StoredPrewarm,
        r#"
        SELECT id, user_id, title, request,
               EXTRACT(EPOCH FROM NOW() - created_at)::float8 AS "age_secs!",
               EXTRACT(EPOCH FROM NOW() - touched_at)::float8 AS "untouched_secs!"
        FROM stream_prewarms
        ORDER BY created_at
        "#
    )
    .fetch_all(exec)
    .await?;
    Ok(rows)
}

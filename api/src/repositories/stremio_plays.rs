use super::Result;
use sqlx::{Executor, Postgres};
use uuid::Uuid;

pub async fn record<'e, E>(
    exec: E,
    option_id: &str,
    stremio_id: &str,
    user_id: Uuid,
    session_id: Uuid,
) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        r#"
        INSERT INTO stremio_plays (option_id, stremio_id, user_id, session_id)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (option_id, stremio_id) DO UPDATE
            SET user_id = EXCLUDED.user_id, session_id = EXCLUDED.session_id, played_at = NOW()
        "#,
        option_id,
        stremio_id,
        user_id,
        session_id,
    )
    .execute(exec)
    .await?;
    Ok(())
}

pub async fn session_of<'e, E>(exec: E, option_id: &str, stremio_id: &str) -> Result<Option<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    Ok(sqlx::query_scalar!(
        "SELECT session_id FROM stremio_plays WHERE option_id = $1 AND stremio_id = $2",
        option_id,
        stremio_id,
    )
    .fetch_optional(exec)
    .await?)
}

pub struct Play {
    pub user_id: Uuid,
    pub stremio_id: String,
}

pub async fn of_session<'e, E>(exec: E, session_id: Uuid) -> Result<Option<Play>>
where
    E: Executor<'e, Database = Postgres>,
{
    Ok(sqlx::query_as!(
        Play,
        "SELECT user_id, stremio_id FROM stremio_plays WHERE session_id = $1
         ORDER BY played_at DESC LIMIT 1",
        session_id,
    )
    .fetch_optional(exec)
    .await?)
}

use sqlx::PgPool;
use uuid::Uuid;

use super::Result;

/// Mark these viewers told about it, returning those who had not been.
pub async fn claim(pool: &PgPool, entity_id: Uuid, users: &[Uuid]) -> Result<Vec<Uuid>> {
    Ok(sqlx::query_scalar!(
        r#"
        INSERT INTO stream_ready_notices (user_id, entity_id)
        SELECT u, $1 FROM UNNEST($2::uuid[]) AS u
        ON CONFLICT DO NOTHING
        RETURNING user_id
        "#,
        entity_id,
        users,
    )
    .fetch_all(pool)
    .await?)
}

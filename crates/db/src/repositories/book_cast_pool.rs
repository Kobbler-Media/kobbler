use sqlx::{Executor, Postgres};
use uuid::Uuid;

use super::Result;
use super::book_cast_vetting::PresetChoice;

pub async fn pool_off<'e, E>(exec: E, book_id: Uuid) -> Result<Vec<String>>
where
    E: Executor<'e, Database = Postgres>,
{
    Ok(sqlx::query_scalar!(
        "SELECT pool_off FROM book_casts WHERE book_id = $1",
        book_id
    )
    .fetch_optional(exec)
    .await?
    .unwrap_or_default())
}

pub async fn set_pool_off<'e, E>(exec: E, book_id: Uuid, off: &[String]) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        "UPDATE book_casts SET pool_off = $2, updated_at = NOW() WHERE book_id = $1",
        book_id,
        off
    )
    .execute(exec)
    .await?;
    Ok(())
}

pub async fn cast_presets<'e, E>(exec: E, book_id: Uuid) -> Result<Vec<PresetChoice>>
where
    E: Executor<'e, Database = Postgres>,
{
    Ok(sqlx::query_as!(
        PresetChoice,
        r#"SELECT id, name, (clip_filename IS NOT NULL) AS "has_clip!"
           FROM user_voice_presets WHERE cast_book_id = $1"#,
        book_id
    )
    .fetch_all(exec)
    .await?)
}

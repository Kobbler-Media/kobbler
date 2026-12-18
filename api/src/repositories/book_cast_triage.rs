use sqlx::{Executor, PgPool, Postgres};
use uuid::Uuid;

use super::Result;
use super::book_cast_vetting::{LineRef, insert_character, recount};

pub enum Answer {
    By {
        id: Uuid,
        name: String,
    },
    /// The new character at this index of the request's new names.
    New(usize),
    Narration,
    NotSpeech,
    /// Back to waiting for a speaker, as the analysis left it: how Undo puts
    /// an answer back.
    Reopen(Option<String>),
}

pub struct Assignment {
    pub line: LineRef,
    pub answer: Answer,
}

/// Every answer or none: `Ok(None)` when a line is not the book's. Returns
/// the ids of the characters made for `new_names`, in their order.
pub async fn assign(
    pool: &PgPool,
    book_id: Uuid,
    assignments: &[Assignment],
    new_names: &[String],
    pool_below: i32,
) -> Result<Option<Vec<Uuid>>> {
    let mut tx = pool.begin().await?;
    let mut created = Vec::with_capacity(new_names.len());
    for name in new_names {
        created.push(insert_character(&mut tx, book_id, name, &[]).await?);
    }
    for a in assignments {
        let (character_id, speaker, not_speech, source) = match &a.answer {
            Answer::By { id, name } => (Some(*id), Some(name.as_str()), false, "user"),
            Answer::New(i) => (
                Some(created[*i]),
                Some(new_names[*i].as_str()),
                false,
                "user",
            ),
            Answer::Narration => (None, None, false, "user"),
            Answer::NotSpeech => (None, None, true, "user"),
            Answer::Reopen(speaker) => (None, speaker.as_deref(), false, "gemma"),
        };
        let done = sqlx::query!(
            r#"UPDATE book_cast_lines
               SET character_id = $4, speaker = $5, not_speech = $6, source = $7
               WHERE book_id = $1 AND segment_index = $2 AND span_start = $3"#,
            book_id,
            a.line.segment_index,
            a.line.span_start,
            character_id,
            speaker,
            not_speech,
            source
        )
        .execute(&mut *tx)
        .await?;
        if done.rows_affected() == 0 {
            return Ok(None);
        }
    }
    recount(&mut tx, book_id, pool_below).await?;
    tx.commit().await?;
    Ok(Some(created))
}

/// `generic` and `pooled` for many characters at once, kept in `edits` as a
/// single character's edit is.
pub async fn set_flags(
    pool: &PgPool,
    book_id: Uuid,
    ids: &[Uuid],
    generic: Option<bool>,
    pooled: Option<bool>,
    pool_below: i32,
) -> Result<()> {
    let mut tx = pool.begin().await?;
    sqlx::query!(
        r#"UPDATE book_cast_characters SET
               generic = COALESCE($3, generic),
               edits = edits
                   || CASE WHEN $3::boolean IS NULL THEN '{}'::jsonb
                           ELSE jsonb_build_object('generic', $3) END
                   || CASE WHEN $4::boolean IS NULL THEN '{}'::jsonb
                           ELSE jsonb_build_object('pooled', $4) END
           WHERE book_id = $1 AND id = ANY($2)"#,
        book_id,
        ids,
        generic,
        pooled
    )
    .execute(&mut *tx)
    .await?;
    recount(&mut tx, book_id, pool_below).await?;
    tx.commit().await?;
    Ok(())
}

pub async fn not_same<'e, E>(exec: E, book_id: Uuid) -> Result<Vec<(Uuid, Uuid)>>
where
    E: Executor<'e, Database = Postgres>,
{
    Ok(sqlx::query!(
        "SELECT a, b FROM book_cast_not_same WHERE book_id = $1",
        book_id
    )
    .fetch_all(exec)
    .await?
    .into_iter()
    .map(|r| (r.a, r.b))
    .collect())
}

pub async fn dismiss<'e, E>(exec: E, book_id: Uuid, x: Uuid, y: Uuid) -> Result<()>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query!(
        r#"INSERT INTO book_cast_not_same (book_id, a, b)
           VALUES ($1, LEAST($2::uuid, $3::uuid), GREATEST($2::uuid, $3::uuid))
           ON CONFLICT DO NOTHING"#,
        book_id,
        x,
        y
    )
    .execute(exec)
    .await?;
    Ok(())
}

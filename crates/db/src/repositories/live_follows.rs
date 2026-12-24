//! Shows and words a viewer follows across the antenna guide and IPTV.

use kobbler_core::programme_title::{contains_words, same_title};
use serde::Serialize;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use super::Result;

#[derive(Debug, Clone, Serialize)]
pub struct Follow {
    pub id: Uuid,
    pub term: String,
    #[serde(rename = "match")]
    pub match_mode: String,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

impl Follow {
    pub fn matches(&self, title: &str) -> bool {
        match self.match_mode.as_str() {
            "title" => same_title(title, &self.term),
            _ => contains_words(title, &self.term),
        }
    }
}

pub async fn list(pool: &PgPool, user_id: Uuid) -> Result<Vec<Follow>> {
    Ok(sqlx::query_as!(
        Follow,
        "SELECT id, term, match_mode, created_at FROM live_follows
         WHERE user_id = $1 ORDER BY created_at, id",
        user_id,
    )
    .fetch_all(pool)
    .await?)
}

/// Following something twice is following it once.
pub async fn add(pool: &PgPool, user_id: Uuid, term: &str, match_mode: &str) -> Result<Follow> {
    Ok(sqlx::query_as!(
        Follow,
        "INSERT INTO live_follows (id, user_id, term, match_mode) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, match_mode, lower(term)) DO UPDATE SET term = live_follows.term
         RETURNING id, term, match_mode, created_at",
        Uuid::now_v7(),
        user_id,
        term,
        match_mode,
    )
    .fetch_one(pool)
    .await?)
}

pub async fn remove(pool: &PgPool, user_id: Uuid, id: Uuid) -> Result<bool> {
    Ok(sqlx::query!(
        "DELETE FROM live_follows WHERE id = $1 AND user_id = $2",
        id,
        user_id,
    )
    .execute(pool)
    .await?
    .rows_affected()
        > 0)
}

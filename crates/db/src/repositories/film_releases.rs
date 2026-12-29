//! Films someone is waiting for: which came out to watch at home, and whose dates to look up
//! again, as a home date is often announced long after the film was listed.

use sqlx::PgPool;
use uuid::Uuid;

use super::{ACTIVE_WANT_STATUSES, Result};

/// As long as Up Next offers a watchlisted film.
const OUT_DAYS: i32 = 30;
/// `movie_home_release` stops looking at home dates after this long.
const DATES_SETTLE_DAYS: i32 = 365;
const PER_RUN: i64 = 50;

pub struct FilmOut {
    pub user_id: Uuid,
    pub movie_id: Uuid,
}

/// Watchlisted films that came out since they were listed and whose viewer was not told.
pub async fn out_since_listed(pool: &PgPool) -> Result<Vec<FilmOut>> {
    Ok(sqlx::query_as!(
        FilmOut,
        r#"
        SELECT w.user_id, m.id AS movie_id
        FROM watchlist_items w
        JOIN movies m ON m.id = w.media_id
        CROSS JOIN LATERAL (
            SELECT movie_home_release(m.release_dates, m.release_date) AS out_on
        ) r
        WHERE w.media_type = 'movie'
          AND r.out_on > w.added_at::date
          AND r.out_on BETWEEN CURRENT_DATE - $1::int AND CURRENT_DATE
          AND NOT EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = m.id)
          AND NOT EXISTS (
              SELECT 1 FROM movie_watch_states ws
              WHERE ws.movie_id = m.id AND ws.user_id = w.user_id
                AND (ws.watched OR ws.position_seconds >= 60)
          )
          AND NOT EXISTS (
              SELECT 1 FROM up_next_dismissals d
              WHERE d.user_id = w.user_id AND d.kind = 'movie' AND d.target = m.id::text
                AND d.dismissed_at >= w.added_at
          )
          AND NOT EXISTS (
              SELECT 1 FROM stream_ready_notices sn
              WHERE sn.user_id = w.user_id AND sn.entity_id = m.id
          )
        ORDER BY m.id
        "#,
        OUT_DAYS,
    )
    .fetch_all(pool)
    .await?)
}

/// Watchlisted or wanted films without a file whose dates were last looked up over a day ago.
pub async fn dates_due(pool: &PgPool) -> Result<Vec<Uuid>> {
    Ok(sqlx::query_scalar!(
        r#"
        SELECT m.id
        FROM movies m
        WHERE (m.want_status = ANY($1) OR EXISTS (
                  SELECT 1 FROM watchlist_items w
                  WHERE w.media_type = 'movie' AND w.media_id = m.id))
          AND (m.release_date IS NULL OR m.release_date >= CURRENT_DATE - $2::int)
          AND COALESCE(m.release_dates_checked_at, m.enriched_at, '-infinity')
              < NOW() - INTERVAL '1 day'
          AND m.identifiers IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = m.id)
        ORDER BY m.release_dates_checked_at NULLS FIRST
        LIMIT $3
        "#,
        &ACTIVE_WANT_STATUSES.map(String::from)[..],
        DATES_SETTLE_DAYS,
        PER_RUN,
    )
    .fetch_all(pool)
    .await?)
}

pub async fn mark_dates_checked(pool: &PgPool, movie_id: Uuid) -> Result<()> {
    sqlx::query!(
        "UPDATE movies SET release_dates_checked_at = NOW() WHERE id = $1",
        movie_id,
    )
    .execute(pool)
    .await?;
    Ok(())
}

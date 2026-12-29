//! Films someone is waiting for: which to download ahead of them, and whose dates to look up
//! again, as a home date is often announced long after the film was listed.

use sqlx::PgPool;
use uuid::Uuid;

use super::dashboard::WATCHLIST_DAYS;
use super::debrid_new_episodes::{Due, retry_due};
use super::{ACTIVE_WANT_STATUSES, Result};

/// `movie_home_release` stops looking at home dates after this long.
const DATES_SETTLE_DAYS: i32 = 365;
const PER_RUN: i64 = 50;

struct Awaited {
    user_id: Uuid,
    movie_id: Uuid,
    on_disk: bool,
    streams: bool,
    news: bool,
}

impl Awaited {
    fn due(&self) -> Due {
        Due {
            user_id: self.user_id,
            media_id: self.movie_id,
            listed: true,
        }
    }
}

/// Films Up Next is holding back for want of a download, each for whoever listed it last.
pub async fn due(pool: &PgPool, job_type: &str) -> Result<Vec<Due>> {
    let mut films = awaited(pool).await?;
    films.retain(|f| f.streams && !f.on_disk);
    films.dedup_by_key(|f| f.movie_id);
    let ids: Vec<Uuid> = films.iter().map(|f| f.movie_id).collect();
    let ready = retry_due(pool, job_type, &ids).await?;
    Ok(films
        .iter()
        .filter(|f| ready.contains(&f.movie_id))
        .map(Awaited::due)
        .collect())
}

/// Downloaded films someone has yet to start.
pub async fn waiting_on_disk(pool: &PgPool) -> Result<Vec<Uuid>> {
    let mut films = awaited(pool).await?;
    films.retain(|f| f.on_disk);
    films.dedup_by_key(|f| f.movie_id);
    Ok(films.iter().map(|f| f.movie_id).collect())
}

/// Downloaded films that came out since they were listed, for every viewer who was not told.
pub async fn unannounced(pool: &PgPool) -> Result<Vec<Due>> {
    let films = awaited(pool).await?;
    Ok(films.iter().filter(|f| f.news).map(Awaited::due).collect())
}

/// Films out at home that Up Next would offer from a watchlist if they could be played. One with
/// no date counts as out only once its details were looked up. A wanted film is Kobload's to
/// fetch on its release day; one still missing after it streams.
async fn awaited(pool: &PgPool) -> Result<Vec<Awaited>> {
    Ok(sqlx::query_as!(
        Awaited,
        r#"
        SELECT w.user_id, m.id AS movie_id,
               debrid_movie_on_disk(m.id) AS "on_disk!",
               m.want_status <> ALL($1) OR COALESCE(r.out_on < CURRENT_DATE, TRUE) AS "streams!",
               debrid_movie_on_disk(m.id)
                   AND COALESCE(r.out_on > w.added_at::date, FALSE)
                   AND NOT EXISTS (
                       SELECT 1 FROM stream_ready_notices sn
                       WHERE sn.user_id = w.user_id AND sn.entity_id = m.id
                   ) AS "news!"
        FROM watchlist_items w
        JOIN movies m ON m.id = w.media_id
        CROSS JOIN LATERAL (
            SELECT movie_home_release(m.release_dates, m.release_date) AS out_on
        ) r
        WHERE w.media_type = 'movie'
          AND (r.out_on <= CURRENT_DATE
               OR (r.out_on IS NULL AND m.is_released IS NOT FALSE
                   AND m.enriched_at IS NOT NULL))
          AND GREATEST(w.added_at, r.out_on::timestamptz) >= NOW() - make_interval(days => $2)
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
        ORDER BY m.id, w.added_at DESC
        "#,
        &ACTIVE_WANT_STATUSES.map(String::from)[..],
        WATCHLIST_DAYS,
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

//! What Up Next will show once it comes out: the next episode of each show a viewer follows
//! and the films on their watchlist.

use serde_json::Value;
use sqlx::PgPool;
use time::Date;
use uuid::Uuid;

use super::Result;

/// A viewer behind on a show still follows it for this long after their last episode.
const BEHIND_DAYS: i32 = 60;
/// One who is caught up is waiting on the next season, which can be well over a year away.
/// Skipping rounds is normal in sport, so there only what is newer than the last event
/// watched counts as being behind.
const CAUGHT_UP_DAYS: i32 = 540;

pub struct UpcomingEpisodeRow {
    pub show_id: Uuid,
    pub show_title: String,
    pub show_images: Value,
    pub content_category: String,
    pub episode_id: Uuid,
    pub season_identifier: String,
    pub episode_identifier: String,
    pub episode_title: Option<String>,
    pub air_date: Date,
    pub watching: bool,
}

pub struct UpcomingMovieRow {
    pub movie_id: Uuid,
    pub title: String,
    pub year: Option<i32>,
    pub images: Value,
    pub out_on: Date,
}

pub async fn episodes(
    pool: &PgPool,
    user_id: Uuid,
    kids_only: bool,
    category: Option<&str>,
    limit: i64,
) -> Result<Vec<UpcomingEpisodeRow>> {
    Ok(sqlx::query_as!(
        UpcomingEpisodeRow,
        r#"
        WITH watched AS (
            SELECT ts.show_id, MAX(COALESCE(ws.watched_at, ws.updated_at)) AS since,
                   MAX(te.air_date) AS newest
            FROM tv_watch_states ws
            JOIN tv_episodes te ON te.id = ws.episode_id
            JOIN tv_seasons ts ON ts.id = te.season_id
            WHERE ws.user_id = $1 AND ws.source <> 'stremio'
              AND (ws.watched OR ws.position_seconds >= 60)
            GROUP BY ts.show_id
        ),
        followed AS (
            SELECT w.show_id, w.since, TRUE AS watching
            FROM watched w
            WHERE w.since >= NOW() - make_interval(days => $3)
               OR (w.since >= NOW() - make_interval(days => $4) AND NOT EXISTS (
                   SELECT 1 FROM tv_seasons ts
                   JOIN tv_episodes te ON te.season_id = ts.id
                   WHERE ts.show_id = w.show_id AND NOT ts.is_special
                     AND te.air_date <= w.since::date
                     AND (te.air_date > w.newest OR NOT EXISTS (
                         SELECT 1 FROM tv_shows sh
                         WHERE sh.id = w.show_id AND sh.content_category = 'sport'
                     ))
                     AND NOT EXISTS (
                         SELECT 1 FROM tv_watch_states ws
                         WHERE ws.episode_id = te.id AND ws.user_id = $1 AND ws.watched
                     )
               ))
            UNION ALL
            SELECT media_id, added_at, FALSE
            FROM watchlist_items
            WHERE user_id = $1 AND media_type = 'show'
        ),
        shows AS (
            SELECT show_id, MAX(since) AS since, BOOL_OR(watching) AS watching
            FROM followed GROUP BY show_id
        )
        SELECT sh.id AS show_id, sh.title AS show_title, sh.images AS show_images,
               sh.content_category,
               next.episode_id, next.season_identifier, next.episode_identifier,
               next.episode_title, next.air_date AS "air_date!", s.watching AS "watching!"
        FROM shows s
        JOIN tv_shows sh ON sh.id = s.show_id
        CROSS JOIN LATERAL (
            SELECT te.id AS episode_id, ts.season_identifier, te.episode_identifier,
                   te.title AS episode_title, te.air_date
            FROM tv_seasons ts
            JOIN tv_episodes te ON te.season_id = ts.id
            WHERE ts.show_id = sh.id AND NOT ts.is_special
              AND te.air_date >= CURRENT_DATE
              AND NOT EXISTS (SELECT 1 FROM tv_episode_file_episodes efe
                              WHERE efe.episode_id = te.id)
              AND NOT EXISTS (SELECT 1 FROM tv_watch_states ws
                              WHERE ws.episode_id = te.id AND ws.user_id = $1 AND ws.watched)
            ORDER BY te.air_date, ts.season_sort_order, te.episode_sort_order
            LIMIT 1
        ) next
        WHERE COALESCE(sh.status, '') NOT IN ('ended', 'canceled')
          AND ($6::text IS NULL OR sh.content_category = $6)
          AND ($2 = FALSE OR kids_allowed(sh.kids_override, sh.content_rating))
          AND NOT EXISTS (
              SELECT 1 FROM up_next_dismissals d
              WHERE d.user_id = $1 AND d.kind = 'show' AND d.target = sh.id::text
                AND d.dismissed_at >= s.since
          )
        ORDER BY next.air_date, sh.title
        LIMIT $5
        "#,
        user_id,
        kids_only,
        BEHIND_DAYS,
        CAUGHT_UP_DAYS,
        limit,
        category,
    )
    .fetch_all(pool)
    .await?)
}

pub async fn movies(
    pool: &PgPool,
    user_id: Uuid,
    kids_only: bool,
    limit: i64,
) -> Result<Vec<UpcomingMovieRow>> {
    Ok(sqlx::query_as!(
        UpcomingMovieRow,
        r#"
        SELECT m.id AS movie_id, m.title, m.year, m.images, r.out_on AS "out_on!"
        FROM watchlist_items w
        JOIN movies m ON m.id = w.media_id
        CROSS JOIN LATERAL (
            SELECT movie_home_release(m.release_dates, m.release_date) AS out_on
        ) r
        WHERE w.user_id = $1 AND w.media_type = 'movie'
          AND r.out_on > CURRENT_DATE
          AND NOT EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = m.id)
          AND ($2 = FALSE OR kids_allowed(m.kids_override, m.content_rating))
          AND NOT EXISTS (
              SELECT 1 FROM up_next_dismissals d
              WHERE d.user_id = $1 AND d.kind = 'movie' AND d.target = m.id::text
                AND d.dismissed_at >= w.added_at
          )
        ORDER BY r.out_on, m.title
        LIMIT $3
        "#,
        user_id,
        kids_only,
        limit,
    )
    .fetch_all(pool)
    .await?)
}

//! Dashboard / "What to Watch" queries.

use std::collections::HashSet;

use sqlx::{Executor, Postgres};
use time::OffsetDateTime;
use uuid::Uuid;

pub struct InProgressBookRow {
    pub book_id: Uuid,
    pub title: String,
    pub images: serde_json::Value,
    pub authors: Option<serde_json::Value>,
    pub progress_percent: Option<f64>,
    pub updated_at: OffsetDateTime,
    pub has_audiobook: bool,
    pub duration_seconds: Option<i32>,
}

pub struct BookRow {
    pub id: Uuid,
    pub title: String,
    pub images: serde_json::Value,
    pub authors: Option<serde_json::Value>,
    pub added_at: OffsetDateTime,
}

pub struct MovieRow {
    pub id: Uuid,
    pub title: String,
    pub year: Option<i32>,
    pub images: serde_json::Value,
    pub added_at: OffsetDateTime,
    pub watched: bool,
}

pub struct EpisodeRow {
    pub show_id: Uuid,
    pub show_title: String,
    pub show_images: serde_json::Value,
    pub season_identifier: String,
    pub episode_id: Uuid,
    pub episode_identifier: String,
    pub episode_title: Option<String>,
    pub added_at: OffsetDateTime,
    pub watched: bool,
}

pub struct InProgressMovieRow {
    pub movie_id: Uuid,
    pub title: String,
    pub year: Option<i32>,
    pub images: serde_json::Value,
    pub position_seconds: i32,
    pub duration_seconds: Option<f64>,
    pub updated_at: OffsetDateTime,
}

pub struct WatchNextEpisodeRow {
    pub show_id: Uuid,
    pub show_title: String,
    pub show_images: serde_json::Value,
    pub content_category: String,
    pub episode_id: Uuid,
    pub season_identifier: String,
    pub episode_identifier: String,
    pub episode_title: Option<String>,
    pub position_seconds: Option<i32>,
    pub duration_seconds: Option<f64>,
    pub updated_at: OffsetDateTime,
}

pub struct WatchlistShowRow {
    pub show_id: Uuid,
    pub show_title: String,
    pub show_images: serde_json::Value,
    pub content_category: String,
    pub episode_id: Uuid,
    pub season_identifier: String,
    pub episode_identifier: String,
    pub episode_title: Option<String>,
    pub surfaced_at: OffsetDateTime,
}

pub struct WatchlistMovieRow {
    pub movie_id: Uuid,
    pub title: String,
    pub year: Option<i32>,
    pub images: serde_json::Value,
    pub surfaced_at: OffsetDateTime,
}

/// Which of these movies and episodes have a file here, rather than only a stream.
pub async fn titles_in_library<'e, E>(exec: E, ids: &[Uuid]) -> Result<HashSet<Uuid>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar!(
        r#"
        SELECT mf.movie_id AS "id!" FROM movie_files mf WHERE mf.movie_id = ANY($1)
        UNION
        SELECT efe.episode_id FROM tv_episode_file_episodes efe
        JOIN tv_episode_files ef ON ef.id = efe.episode_file_id
        WHERE efe.episode_id = ANY($1)
        "#,
        ids,
    )
    .fetch_all(exec)
    .await?;
    Ok(rows.into_iter().collect())
}

pub async fn in_progress_movies<'e, E>(
    exec: E,
    user_id: Uuid,
    kids_only: bool,
) -> Result<Vec<InProgressMovieRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query_as!(
        InProgressMovieRow,
        r#"
        SELECT
            m.id AS movie_id,
            m.title,
            m.year,
            m.images AS "images: serde_json::Value",
            ws.position_seconds AS "position_seconds!",
            COALESCE(
                (SELECT MAX(mf.duration_seconds) FROM movie_files mf
                 WHERE mf.movie_id = m.id AND mf.available = true),
                (SELECT (ds.probe_data->>'duration')::float8 FROM debrid_stream_sessions ds
                 WHERE ds.media_type = 'movie' AND ds.media_id = m.id AND ds.probe_data IS NOT NULL
                 ORDER BY ds.updated_at DESC LIMIT 1)
            ) AS "duration_seconds?: f64",
            ws.updated_at AS "updated_at!"
        FROM movie_watch_states ws
        JOIN movies m ON m.id = ws.movie_id
        WHERE ws.user_id = $1
          AND ws.position_seconds IS NOT NULL
          AND ws.position_seconds >= 60
          AND ws.watched = FALSE
          AND ws.source <> 'stremio'
          AND ws.updated_at >= NOW() - INTERVAL '14 days'
          AND ($2 = FALSE OR kids_allowed(m.kids_override, m.content_rating))
          AND NOT EXISTS (
              SELECT 1 FROM up_next_dismissals d
              WHERE d.user_id = $1 AND d.kind = 'movie' AND d.target = m.id::text
                AND d.dismissed_at >= ws.updated_at
          )
        ORDER BY ws.updated_at DESC
        LIMIT 20
        "#,
        user_id,
        kids_only,
    )
    .fetch_all(exec)
    .await
}

/// Up-next TV episodes: one entry per show, deduped, with 14-day expiry and
/// new-season exception.
///
/// Availability rules for the `up_next` CTE branch:
///   - Wanted episodes require a real file (kobload will set one once grabbed).
///   - A debrid-only episode (`want_status = 'none'`) that aired on or after the
///     viewer's last watch of the show, within `NEW_EPISODE_WAIT_DAYS`, or is listed for
///     later, waits until a release of it is downloaded (`debrid_new_episode_watch`
///     fetches it): release day rarely has one yet, and listed dates can run late.
///   - Other debrid-only episodes appear 24h after their stored DATE, so a binge
///     doesn't hinge on a download ahead surviving eviction, and an episode the watch
///     gave up on isn't hidden for good.
///
/// Imported Stremio history says how far into a show the viewer is, but never puts it
/// here: `show_activity` needs something watched in Kobbler or Plex.
///
/// A sport league is followed live, so `sport_next` replaces `up_next` for it: the
/// newest available event, only while every watched event is older and it aired within
/// `RECENT_EVENT_DAYS`. An event left half way is dropped once a newer one is watched.
pub async fn watch_next_episodes<'e, E>(
    exec: E,
    user_id: Uuid,
    kids_only: bool,
    category: Option<&str>,
) -> Result<Vec<WatchNextEpisodeRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query_as!(
        WatchNextEpisodeRow,
        r#"
        WITH
        last_watched AS (
            SELECT DISTINCT ON (ts.show_id)
                ts.show_id,
                ts.season_sort_order AS last_season_sort,
                te.episode_sort_order AS last_episode_sort,
                ts.id AS last_season_id,
                MAX(COALESCE(ws.watched_at, ws.updated_at)) OVER (PARTITION BY ts.show_id)
                    AS last_watched_at
            FROM tv_watch_states ws
            JOIN tv_episodes te ON te.id = ws.episode_id
            JOIN tv_seasons ts ON ts.id = te.season_id AND NOT ts.is_special
            WHERE ws.user_id = $1 AND ws.watched = TRUE
            ORDER BY ts.show_id, ts.season_sort_order DESC, te.episode_sort_order DESC
        ),
        in_progress AS (
            SELECT DISTINCT ON (ts.show_id)
                ts.show_id,
                te.id AS episode_id,
                ts.season_sort_order,
                ts.season_identifier,
                te.episode_identifier,
                te.title AS episode_title,
                ws.position_seconds,
                ws.updated_at
            FROM tv_watch_states ws
            JOIN tv_episodes te ON te.id = ws.episode_id
            JOIN tv_seasons ts ON ts.id = te.season_id AND NOT ts.is_special
            WHERE ws.user_id = $1
              AND ws.position_seconds >= 60
              AND ws.watched = FALSE
              AND ws.source <> 'stremio'
              AND NOT EXISTS (
                  SELECT 1
                  FROM tv_shows sh
                  JOIN tv_seasons ts2 ON ts2.show_id = sh.id AND NOT ts2.is_special
                  JOIN tv_episodes te2 ON te2.season_id = ts2.id
                  JOIN tv_watch_states ws2 ON ws2.episode_id = te2.id
                  WHERE sh.id = ts.show_id AND sh.content_category = 'sport'
                    AND ws2.user_id = $1 AND ws2.watched AND ws2.updated_at > ws.updated_at
                    AND (COALESCE(te2.air_date, '-infinity'), COALESCE(te2.air_time, '-infinity'),
                         ts2.season_sort_order, te2.episode_sort_order)
                        > (COALESCE(te.air_date, '-infinity'), COALESCE(te.air_time, '-infinity'),
                           ts.season_sort_order, te.episode_sort_order)
              )
            ORDER BY ts.show_id, ws.updated_at DESC
        ),
        sport_events AS (
            SELECT
                ts.show_id,
                te.id AS episode_id,
                ts.season_sort_order,
                ts.season_identifier,
                te.episode_identifier,
                te.title AS episode_title,
                COALESCE(te.air_date, (
                    SELECT MAX(ef.created_at)::date FROM tv_episode_file_episodes efe
                    JOIN tv_episode_files ef ON ef.id = efe.episode_file_id
                    WHERE efe.episode_id = te.id
                )) AS out_on,
                ROW_NUMBER() OVER (
                    PARTITION BY ts.show_id
                    ORDER BY te.air_date ASC NULLS FIRST, te.air_time ASC NULLS FIRST,
                             ts.season_sort_order, te.episode_sort_order
                ) AS recency,
                (
                    EXISTS (
                        SELECT 1 FROM tv_episode_file_episodes efe
                        JOIN tv_episode_files ef ON ef.id = efe.episode_file_id
                        WHERE efe.episode_id = te.id
                    )
                    OR (te.want_status = 'none'
                        AND te.air_date IS NOT NULL
                        AND (te.air_date::timestamp + INTERVAL '1 day') <= NOW())
                ) AS available,
                EXISTS (
                    SELECT 1 FROM tv_watch_states ws
                    WHERE ws.episode_id = te.id AND ws.user_id = $1 AND ws.watched = TRUE
                ) AS watched
            FROM tv_shows sh
            JOIN tv_seasons ts ON ts.show_id = sh.id AND NOT ts.is_special
            JOIN tv_episodes te ON te.season_id = ts.id
            WHERE sh.content_category = 'sport'
              AND sh.id IN (SELECT show_id FROM last_watched)
        ),
        sport_ranked AS (
            SELECT *, MAX(recency) FILTER (WHERE watched) OVER (PARTITION BY show_id)
                AS last_watched_recency
            FROM sport_events
        ),
        sport_next AS (
            SELECT DISTINCT ON (se.show_id)
                se.show_id, se.episode_id, se.season_sort_order, se.season_identifier,
                se.episode_identifier, se.episode_title
            FROM sport_ranked se
            WHERE se.available
              AND NOT se.watched
              AND se.out_on >= CURRENT_DATE - $4::int
              AND NOT EXISTS (SELECT 1 FROM in_progress ip WHERE ip.show_id = se.show_id)
              AND se.recency > se.last_watched_recency
            ORDER BY se.show_id, se.recency DESC
        ),
        up_next AS (
            SELECT DISTINCT ON (lw.show_id)
                lw.show_id,
                te.id AS episode_id,
                ts.season_sort_order,
                ts.season_identifier,
                te.episode_identifier,
                te.title AS episode_title
            FROM last_watched lw
            JOIN tv_seasons ts ON ts.show_id = lw.show_id AND NOT ts.is_special
            JOIN tv_episodes te ON te.season_id = ts.id
            WHERE NOT EXISTS (SELECT 1 FROM in_progress ip WHERE ip.show_id = lw.show_id)
              AND NOT EXISTS (
                  SELECT 1 FROM tv_shows sh
                  WHERE sh.id = lw.show_id AND sh.content_category = 'sport'
              )
              AND (ts.season_sort_order, te.episode_sort_order) >
                  (lw.last_season_sort, lw.last_episode_sort)
              AND (
                  EXISTS (
                      SELECT 1 FROM tv_episode_file_episodes efe
                      JOIN tv_episode_files ef ON ef.id = efe.episode_file_id
                      WHERE efe.episode_id = te.id
                  )
                  OR (te.want_status = 'none'
                      AND te.air_date IS NOT NULL
                      AND CASE
                          WHEN te.air_date >= lw.last_watched_at::date
                               AND te.air_date >= CURRENT_DATE - $3::int
                              THEN debrid_episode_on_disk(te.id)
                          ELSE (te.air_date::timestamp + INTERVAL '1 day') <= NOW()
                      END)
              )
              AND NOT EXISTS (
                  SELECT 1 FROM tv_watch_states ws2
                  WHERE ws2.episode_id = te.id AND ws2.user_id = $1 AND ws2.watched = TRUE
              )
            ORDER BY lw.show_id, ts.season_sort_order, te.episode_sort_order
        ),
        combined AS (
            SELECT show_id, episode_id, season_sort_order, season_identifier,
                   episode_identifier, episode_title, position_seconds
            FROM in_progress
            UNION ALL
            SELECT show_id, episode_id, season_sort_order, season_identifier,
                   episode_identifier, episode_title, NULL::int4
            FROM up_next
            UNION ALL
            SELECT show_id, episode_id, season_sort_order, season_identifier,
                   episode_identifier, episode_title, NULL::int4
            FROM sport_next
        ),
        show_activity AS (
            SELECT ts.show_id, MAX(COALESCE(ws.watched_at, ws.updated_at)) AS last_activity
            FROM tv_watch_states ws
            JOIN tv_episodes te ON te.id = ws.episode_id
            JOIN tv_seasons ts ON ts.id = te.season_id
            WHERE ws.user_id = $1 AND ws.source <> 'stremio'
            GROUP BY ts.show_id
        )
        SELECT
            c.show_id AS "show_id!",
            tshow.title AS "show_title!",
            tshow.images AS "show_images!: serde_json::Value",
            tshow.content_category AS "content_category!",
            c.episode_id AS "episode_id!",
            c.season_identifier AS "season_identifier!",
            c.episode_identifier AS "episode_identifier!",
            c.episode_title,
            c.position_seconds,
            COALESCE(
                (SELECT MAX(tef.duration_seconds) FROM tv_episode_files tef
                 JOIN tv_episode_file_episodes tefe ON tefe.episode_file_id = tef.id
                 WHERE tefe.episode_id = c.episode_id AND tef.available = true),
                (SELECT (ds.probe_data->>'duration')::float8 FROM debrid_stream_sessions ds
                 WHERE ds.media_type = 'episode' AND ds.media_id = c.episode_id
                   AND ds.probe_data IS NOT NULL
                 ORDER BY ds.updated_at DESC LIMIT 1)
            ) AS "duration_seconds?: f64",
            sa.last_activity AS "updated_at!"
        FROM combined c
        JOIN tv_shows tshow ON tshow.id = c.show_id
            AND tshow.content_category IN ('tv', 'sport')
            AND ($5::text IS NULL OR tshow.content_category = $5)
        JOIN show_activity sa ON sa.show_id = c.show_id
        LEFT JOIN last_watched lw ON lw.show_id = c.show_id
        WHERE ($2 = FALSE OR kids_allowed(tshow.kids_override, tshow.content_rating))
          AND NOT EXISTS (
              SELECT 1 FROM up_next_dismissals d
              WHERE d.user_id = $1 AND d.kind = 'show' AND d.target = c.show_id::text
                AND d.dismissed_at >= sa.last_activity
          )
          AND (
            sa.last_activity >= NOW() - INTERVAL '14 days'
            OR (tshow.content_category = 'sport' AND EXISTS (
                SELECT 1 FROM tv_episodes te5
                WHERE te5.id = c.episode_id AND te5.air_date >= CURRENT_DATE - $4::int
            ))
            OR (
                  c.season_sort_order > lw.last_season_sort
                  AND lw.last_episode_sort = (
                      SELECT MAX(te2.episode_sort_order)
                      FROM tv_episodes te2
                      WHERE te2.season_id = lw.last_season_id
                  )
                  AND (
                      EXISTS (
                          SELECT 1 FROM tv_episodes te3
                          WHERE te3.id = c.episode_id
                            AND te3.air_date >= CURRENT_DATE - 30
                      )
                      OR EXISTS (
                          SELECT 1 FROM tv_episode_file_episodes efe3
                          JOIN tv_episode_files ef3 ON ef3.id = efe3.episode_file_id
                          WHERE efe3.episode_id = c.episode_id
                            AND ef3.created_at >= NOW() - INTERVAL '30 days'
                      )
                      OR EXISTS (
                          SELECT 1 FROM debrid_stream_sessions ds
                          JOIN tv_episodes te4 ON te4.id = ds.media_id
                          JOIN tv_seasons ts4 ON ts4.id = te4.season_id
                          WHERE ds.media_type = 'episode'
                            AND ts4.show_id = lw.show_id
                            AND ds.created_at >= NOW() - INTERVAL '30 days'
                      )
                  )
            )
          )
        ORDER BY sa.last_activity DESC
        LIMIT 20
        "#,
        user_id,
        kids_only,
        NEW_EPISODE_WAIT_DAYS,
        RECENT_EVENT_DAYS,
        category,
    )
    .fetch_all(exec)
    .await
}

pub async fn in_progress_books<'e, E>(
    exec: E,
    user_id: Uuid,
    shelf: BookShelf,
) -> Result<Vec<InProgressBookRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    let (no_ebooks, no_audiobooks) = shelf.excludes();
    sqlx::query_as!(
        InProgressBookRow,
        r#"
        SELECT
            b.id AS book_id,
            b.title,
            b.images AS "images: serde_json::Value",
            COALESCE(
                (SELECT jsonb_agg(DISTINCT jsonb_build_object('name', a2.name))
                 FROM book_authors ba2
                 JOIN authors a2 ON a2.id = ba2.author_id
                 WHERE ba2.book_id = b.id),
                '[]'::jsonb
            ) AS "authors: serde_json::Value",
            (SELECT bm.progress_percent
             FROM reading_states rs
             JOIN reading_bookmark bm ON bm.reading_state_id = rs.id
             WHERE rs.user_id = $1 AND rs.book_id = b.id
             ORDER BY rs.updated_at DESC
             LIMIT 1) AS "progress_percent?",
            COALESCE(ubd.reading_status_updated_at, ubd.updated_at) AS "updated_at!",
            EXISTS (
                SELECT 1 FROM audiobook_files af WHERE af.book_id = b.id
            ) AS "has_audiobook!",
            b.duration_seconds
        FROM user_book_data ubd
        JOIN books b ON b.id = ubd.book_id
        WHERE ubd.user_id = $1
          AND ubd.reading_status = 'reading'
          AND NOT ($2 AND NOT EXISTS (SELECT 1 FROM audiobook_files af WHERE af.book_id = b.id))
          AND NOT ($3 AND EXISTS (SELECT 1 FROM audiobook_files af WHERE af.book_id = b.id)
                   AND NOT EXISTS (SELECT 1 FROM book_files bf WHERE bf.book_id = b.id))
        ORDER BY COALESCE(ubd.reading_status_updated_at, ubd.updated_at) DESC
        LIMIT 20
        "#,
        user_id,
        no_ebooks,
        no_audiobooks,
    )
    .fetch_all(exec)
    .await
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum BookShelf {
    Any,
    Ebook,
    Audiobook,
}

impl BookShelf {
    /// (books that are only ebooks, books that are only audiobooks) to leave out.
    fn excludes(self) -> (bool, bool) {
        (self == Self::Audiobook, self == Self::Ebook)
    }
}

pub struct NextInSeriesRow {
    pub book_id: Uuid,
    pub title: String,
    pub images: serde_json::Value,
    pub series_name: String,
    pub series_index: f64,
    pub has_ebook: bool,
}

/// The next book on the shelf in each series the user has finished one of, latest finished
/// first. A series they are in the middle of a book of is left to the Continue row.
pub async fn next_in_series<'e, E>(
    exec: E,
    user_id: Uuid,
    shelf: BookShelf,
) -> Result<Vec<NextInSeriesRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    let (no_ebooks, no_audiobooks) = shelf.excludes();
    sqlx::query_as!(
        NextInSeriesRow,
        r#"
        WITH done AS (
            SELECT bs.series_id, MAX(bs.series_index) AS reached,
                   MAX(ubd.reading_status_updated_at) AS since
            FROM user_book_data ubd
            JOIN book_series bs ON bs.book_id = ubd.book_id AND bs.series_index IS NOT NULL
            WHERE ubd.user_id = $1 AND ubd.reading_status = 'finished'
            GROUP BY bs.series_id
        )
        SELECT next.id AS book_id, next.title, next.images AS "images: serde_json::Value",
               s.name AS series_name, next.series_index AS "series_index!",
               next.has_ebook AS "has_ebook!"
        FROM done d
        JOIN series s ON s.id = d.series_id
        CROSS JOIN LATERAL (
            SELECT b.id, b.title, b.images, bs.series_index, f.has_ebook
            FROM book_series bs
            JOIN books b ON b.id = bs.book_id
            CROSS JOIN LATERAL (
                SELECT EXISTS (SELECT 1 FROM book_files bf WHERE bf.book_id = b.id) AS has_ebook,
                       EXISTS (SELECT 1 FROM audiobook_files af WHERE af.book_id = b.id)
                           AS has_audiobook
            ) f
            WHERE bs.series_id = d.series_id AND bs.series_index > d.reached
              AND ((f.has_ebook AND NOT $2) OR (f.has_audiobook AND NOT $3))
            ORDER BY bs.series_index
            LIMIT 1
        ) next
        WHERE NOT EXISTS (
            SELECT 1 FROM book_series bs
            JOIN user_book_data ubd ON ubd.book_id = bs.book_id
            WHERE bs.series_id = d.series_id AND ubd.user_id = $1
              AND ubd.reading_status = 'reading'
        )
        ORDER BY d.since DESC NULLS LAST
        LIMIT 12
        "#,
        user_id,
        no_ebooks,
        no_audiobooks,
    )
    .fetch_all(exec)
    .await
}

pub async fn recent_books<'e, E>(exec: E, shelf: BookShelf) -> Result<Vec<BookRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    // A format bought years after the book was shelved is new to that format's shelf but
    // not to the library, so the format rails date from the file, not from books.created_at.
    let (ebook, audiobook) = match shelf {
        BookShelf::Any => (false, false),
        BookShelf::Ebook => (true, false),
        BookShelf::Audiobook => (false, true),
    };
    sqlx::query_as!(
        BookRow,
        r#"
        SELECT
            b.id,
            b.title,
            b.images as "images: serde_json::Value",
            COALESCE(
                (SELECT jsonb_agg(DISTINCT jsonb_build_object('name', a2.name))
                 FROM book_authors ba2
                 JOIN authors a2 ON a2.id = ba2.author_id
                 WHERE ba2.book_id = b.id),
                '[]'::jsonb
            ) as "authors: serde_json::Value",
            (CASE WHEN $1 THEN f.ebook_added_at WHEN $2 THEN f.audio_added_at ELSE b.created_at END) as "added_at!"
        FROM (
            SELECT book_id, MAX(ebook_added_at) AS ebook_added_at, MAX(audio_added_at) AS audio_added_at
            FROM (
                SELECT bf.book_id, bf.added_at AS ebook_added_at, NULL::timestamptz AS audio_added_at
                FROM book_files bf
                UNION ALL
                SELECT af.book_id, NULL, af.added_at FROM audiobook_files af
            ) files
            GROUP BY book_id
        ) f
        JOIN books b ON b.id = f.book_id
        WHERE CASE
            WHEN $1 THEN f.ebook_added_at IS NOT NULL
            WHEN $2 THEN f.audio_added_at IS NOT NULL
            ELSE TRUE
        END
        ORDER BY (CASE WHEN $1 THEN f.ebook_added_at WHEN $2 THEN f.audio_added_at ELSE b.created_at END) DESC
        LIMIT 12
        "#,
        ebook,
        audiobook,
    )
    .fetch_all(exec)
    .await
}

pub async fn recent_movies<'e, E>(
    exec: E,
    user_id: Uuid,
    kids_only: bool,
) -> Result<Vec<MovieRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query_as!(
        MovieRow,
        r#"
        SELECT
            m.id,
            m.title,
            m.year,
            m.images as "images: serde_json::Value",
            MAX(mf.created_at) as "added_at!: OffsetDateTime",
            COALESCE(BOOL_OR(mws.watched), FALSE) as "watched!"
        FROM movies m
        JOIN movie_files mf ON mf.movie_id = m.id AND mf.available = true
        LEFT JOIN movie_watch_states mws ON mws.movie_id = m.id AND mws.user_id = $2
        WHERE $1 = FALSE OR kids_allowed(m.kids_override, m.content_rating)
        GROUP BY m.id, m.title, m.year, m.images
        ORDER BY MAX(mf.created_at) DESC
        LIMIT 12
        "#,
        kids_only,
        user_id,
    )
    .fetch_all(exec)
    .await
}

pub async fn recent_episodes<'e, E>(
    exec: E,
    user_id: Uuid,
    content_category: &str,
    kids_only: bool,
) -> Result<Vec<EpisodeRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query_as!(
        EpisodeRow,
        r#"
        SELECT
            sub.show_id as "show_id!",
            sub.show_title as "show_title!",
            sub.show_images as "show_images!: serde_json::Value",
            sub.season_identifier as "season_identifier!",
            sub.episode_id as "episode_id!",
            sub.episode_identifier as "episode_identifier!",
            sub.episode_title,
            sub.added_at as "added_at!",
            COALESCE(tws.watched, FALSE) as "watched!"
        FROM (
            SELECT DISTINCT ON (tshow.id)
                tshow.id as show_id,
                tshow.title as show_title,
                tshow.images as show_images,
                ts.season_identifier,
                te.id as episode_id,
                te.episode_identifier,
                te.title as episode_title,
                tef.created_at as added_at
            FROM tv_episode_files tef
            JOIN tv_episode_file_episodes tefe ON tefe.episode_file_id = tef.id
            JOIN tv_episodes te ON te.id = tefe.episode_id
            JOIN tv_seasons ts ON te.season_id = ts.id
            JOIN tv_shows tshow ON ts.show_id = tshow.id
            WHERE tef.available = true AND tshow.content_category = $1
              AND ($2 = FALSE OR kids_allowed(tshow.kids_override, tshow.content_rating))
            ORDER BY tshow.id, tef.created_at DESC
        ) sub
        LEFT JOIN tv_watch_states tws ON tws.episode_id = sub.episode_id AND tws.user_id = $3
        ORDER BY sub.added_at DESC
        LIMIT 12
        "#,
        content_category,
        kids_only,
        user_id,
    )
    .fetch_all(exec)
    .await
}

/// Days a watchlisted title stays on Up Next once it could be watched, counted from the
/// latest of being listed, coming out and arriving in the library.
const WATCHLIST_DAYS: i32 = 30;

/// Watchlisted shows the user has not started, resolved to the episode they
/// would start on: the first non-special episode with no watched state, or for a sport
/// league its newest available event.
///
/// Shows watched in Kobbler or Plex are excluded — `dashboard::watch_next_episodes`
/// already covers those through its `show_activity` branch, and surfacing both
/// would double up the card.
pub async fn watchlist_shows<'e, E>(
    exec: E,
    user_id: Uuid,
    kids_only: bool,
    category: Option<&str>,
) -> Result<Vec<WatchlistShowRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query_as!(
        WatchlistShowRow,
        r#"
        WITH start AS (
            SELECT DISTINCT ON (w.media_id)
                tshow.id AS show_id,
                tshow.title AS show_title,
                tshow.images AS show_images,
                tshow.content_category,
                te.id AS episode_id,
                ts.season_identifier,
                te.episode_identifier,
                te.title AS episode_title,
                w.added_at,
                COALESCE(te.air_date, tshow.first_aired) AS out_on,
                (SELECT MAX(ef.created_at) FROM tv_episode_file_episodes efe
                 JOIN tv_episode_files ef ON ef.id = efe.episode_file_id
                 WHERE efe.episode_id = te.id) AS file_at
            FROM watchlist_items w
            JOIN tv_shows tshow ON tshow.id = w.media_id
            JOIN tv_seasons ts ON ts.show_id = tshow.id AND NOT ts.is_special
            JOIN tv_episodes te ON te.season_id = ts.id
            WHERE w.user_id = $1
              AND w.media_type = 'show'
              AND ($5::text IS NULL OR tshow.content_category = $5)
              AND (
                  tshow.content_category = 'tv'
                  OR (tshow.content_category = 'sport' AND (
                      EXISTS (
                          SELECT 1 FROM tv_episode_file_episodes efe
                          JOIN tv_episode_files ef ON ef.id = efe.episode_file_id
                          WHERE efe.episode_id = te.id
                      )
                      OR (te.want_status = 'none'
                          AND te.air_date IS NOT NULL
                          AND (te.air_date::timestamp + INTERVAL '1 day') <= NOW())
                  ))
              )
              AND ($2 = FALSE OR kids_allowed(tshow.kids_override, tshow.content_rating))
              AND NOT EXISTS (
                  SELECT 1 FROM up_next_dismissals d
                  WHERE d.user_id = $1 AND d.kind = 'show' AND d.target = tshow.id::text
                    AND d.dismissed_at >= w.added_at
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM tv_watch_states ws
                  JOIN tv_episodes te2 ON te2.id = ws.episode_id
                  JOIN tv_seasons ts2 ON ts2.id = te2.season_id
                  WHERE ws.user_id = $1 AND ts2.show_id = tshow.id AND ws.source <> 'stremio'
              )
              AND NOT EXISTS (
                  SELECT 1 FROM tv_watch_states ws
                  WHERE ws.user_id = $1 AND ws.episode_id = te.id AND ws.watched
              )
            ORDER BY w.media_id,
                     (CASE WHEN tshow.content_category = 'sport' THEN te.air_date END) DESC NULLS LAST,
                     (CASE WHEN tshow.content_category = 'sport' THEN te.air_time END) DESC NULLS LAST,
                     (CASE WHEN tshow.content_category = 'sport' THEN ts.season_sort_order END) DESC,
                     (CASE WHEN tshow.content_category = 'sport' THEN te.episode_sort_order END) DESC,
                     ts.season_sort_order, te.episode_sort_order
        )
        SELECT show_id, show_title, show_images AS "show_images: serde_json::Value",
               content_category, episode_id, season_identifier, episode_identifier,
               episode_title,
               GREATEST(added_at, file_at, out_on::timestamptz) AS "surfaced_at!"
        FROM start
        WHERE (file_at IS NOT NULL OR out_on <= CURRENT_DATE)
          AND GREATEST(added_at, file_at, out_on::timestamptz) >= NOW() - make_interval(days => $3)
          AND (content_category <> 'sport' OR out_on >= CURRENT_DATE - $4::int)
        "#,
        user_id,
        kids_only,
        WATCHLIST_DAYS,
        RECENT_EVENT_DAYS,
        category,
    )
    .fetch_all(exec)
    .await
}

/// Watchlisted movies the user has neither watched nor started. In-progress
/// ones are already returned by `dashboard::in_progress_movies`.
pub async fn watchlist_movies<'e, E>(
    exec: E,
    user_id: Uuid,
    kids_only: bool,
) -> Result<Vec<WatchlistMovieRow>, sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query_as!(
        WatchlistMovieRow,
        r#"
        WITH listed AS (
            SELECT m.id, m.title, m.year, m.images, m.is_released, w.added_at,
                   movie_home_release(m.release_dates, m.release_date) AS out_on,
                   (SELECT MAX(mf.created_at) FROM movie_files mf WHERE mf.movie_id = m.id)
                       AS file_at
            FROM watchlist_items w
            JOIN movies m ON m.id = w.media_id
            WHERE w.user_id = $1
              AND w.media_type = 'movie'
              AND ($2 = FALSE OR kids_allowed(m.kids_override, m.content_rating))
              AND NOT EXISTS (
                  SELECT 1 FROM up_next_dismissals d
                  WHERE d.user_id = $1 AND d.kind = 'movie' AND d.target = m.id::text
                    AND d.dismissed_at >= w.added_at
              )
              AND NOT EXISTS (
                  SELECT 1 FROM movie_watch_states ws
                  WHERE ws.movie_id = m.id
                    AND ws.user_id = $1
                    AND (ws.watched = TRUE OR COALESCE(ws.position_seconds, 0) >= 60)
              )
        )
        SELECT id AS movie_id, title, year, images AS "images: serde_json::Value",
               GREATEST(added_at, file_at, out_on::timestamptz) AS "surfaced_at!"
        FROM listed
        WHERE (file_at IS NOT NULL OR out_on <= CURRENT_DATE
               OR (out_on IS NULL AND is_released IS NOT FALSE))
          AND GREATEST(added_at, file_at, out_on::timestamptz) >= NOW() - make_interval(days => $3)
        "#,
        user_id,
        kids_only,
        WATCHLIST_DAYS,
    )
    .fetch_all(exec)
    .await
}

/// How long after a debrid episode airs Up Next holds it back for a download, and the
/// new-episode watch keeps looking for one: releases trickle in over the first day or
/// two, and past a week nothing usable is coming.
pub const NEW_EPISODE_WAIT_DAYS: i32 = 7;

/// How long a sport event stays worth offering by itself, in Up Next or as what plays next.
/// Nobody works through a league's backlog.
pub const RECENT_EVENT_DAYS: i32 = 14;

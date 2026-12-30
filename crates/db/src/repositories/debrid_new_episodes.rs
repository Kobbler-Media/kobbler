use std::collections::HashSet;

use sqlx::PgPool;
use uuid::Uuid;

use super::Result;
use super::dashboard::WATCHLIST_DAYS;

// Air dates are stored as the broadcast date and compared to the database's UTC date, where
// a US evening premiere is already tomorrow.
const RECENT_AIR_DAYS: i32 = 2;
const RECENT_RETRY_HOURS: f64 = 2.0;
const RETRY_HOURS: f64 = 12.0;
// Real early releases land at most this far ahead of the listed date; earlier ones were fakes.
pub(super) const EARLY_RELEASE_DAYS: i32 = 3;
/// An episode found later than this after it aired is no longer news.
const NEWS_DAYS: i32 = 7;

/// An episode or film a viewer waits for.
pub struct Due {
    pub user_id: Uuid,
    pub media_id: Uuid,
    /// On their watchlist, not started.
    pub listed: bool,
}

struct Awaited {
    user_id: Uuid,
    episode_id: Uuid,
    on_disk: bool,
    streams: bool,
    news: bool,
    listed: bool,
}

impl Awaited {
    fn due(&self) -> Due {
        Due {
            user_id: self.user_id,
            media_id: self.episode_id,
            listed: self.listed,
        }
    }
}

/// Episodes Up Next is holding back for want of a download, each for the viewer who watched
/// its show last. One whose last download ahead is still standing is left to it: see
/// [`retry_due`].
pub async fn due(pool: &PgPool, job_type: &str) -> Result<Vec<Due>> {
    let mut candidates = awaited(pool).await?;
    candidates.retain(|c| c.streams && !c.on_disk);
    candidates.dedup_by_key(|c| c.episode_id);
    let ids: Vec<Uuid> = candidates.iter().map(|c| c.episode_id).collect();
    let ready = retry_due(pool, job_type, &ids).await?;
    Ok(candidates
        .iter()
        .filter(|c| ready.contains(&c.episode_id))
        .map(Awaited::due)
        .collect())
}

/// Downloaded episodes someone is up to.
pub async fn waiting_on_disk(pool: &PgPool) -> Result<Vec<Uuid>> {
    let mut candidates = awaited(pool).await?;
    candidates.retain(|c| c.on_disk);
    candidates.dedup_by_key(|c| c.episode_id);
    Ok(candidates.iter().map(|c| c.episode_id).collect())
}

/// New episodes on disk, for every viewer waiting on one who was not told. One that was there
/// while they still watched the show is no news: it was what played next.
pub async fn unannounced(pool: &PgPool) -> Result<Vec<Due>> {
    let candidates = awaited(pool).await?;
    Ok(candidates
        .iter()
        .filter(|c| c.news)
        .map(Awaited::due)
        .collect())
}

/// Each viewer's next episode of a show they follow, out or about to be, or the one they would
/// start a watchlisted show on. A show leaves once Up Next would drop it anyway (14 days without
/// a watch, unless it is a new season, or known only from Stremio history) or was dismissed. A
/// wanted episode is Kobload's to fetch on its release day; one still missing after it streams.
async fn awaited(pool: &PgPool) -> Result<Vec<Awaited>> {
    Ok(sqlx::query_as!(
        Awaited,
        r#"
        WITH last_watched AS (
            SELECT DISTINCT ON (ws.user_id, ts.show_id)
                ws.user_id,
                ts.show_id,
                ts.season_sort_order AS last_season_sort,
                te.episode_sort_order AS last_episode_sort,
                MAX(COALESCE(ws.watched_at, ws.updated_at))
                    OVER (PARTITION BY ws.user_id, ts.show_id) AS last_watched_at
            FROM tv_watch_states ws
            JOIN tv_episodes te ON te.id = ws.episode_id
            JOIN tv_seasons ts ON ts.id = te.season_id AND NOT ts.is_special
            WHERE ws.watched
            ORDER BY ws.user_id, ts.show_id, ts.season_sort_order DESC, te.episode_sort_order DESC
        ),
        following AS (
            SELECT DISTINCT ON (lw.user_id, lw.show_id)
                lw.user_id,
                lw.show_id,
                lw.last_watched_at,
                lw.last_season_sort < ts.season_sort_order AS new_season,
                te.id AS episode_id,
                te.air_date,
                te.want_status
            FROM last_watched lw
            JOIN tv_shows sh ON sh.id = lw.show_id AND sh.content_category = 'tv'
            JOIN tv_seasons ts ON ts.show_id = lw.show_id AND NOT ts.is_special
            JOIN tv_episodes te ON te.season_id = ts.id
            WHERE (ts.season_sort_order, te.episode_sort_order)
                  > (lw.last_season_sort, lw.last_episode_sort)
              AND EXISTS (
                  SELECT 1 FROM tv_watch_states ws
                  JOIN tv_episodes te2 ON te2.id = ws.episode_id
                  JOIN tv_seasons ts2 ON ts2.id = te2.season_id
                  WHERE ws.user_id = lw.user_id AND ts2.show_id = lw.show_id
                    AND ws.source <> 'stremio'
              )
            ORDER BY lw.user_id, lw.show_id, ts.season_sort_order, te.episode_sort_order
        ),
        listed AS (
            SELECT DISTINCT ON (w.user_id, w.media_id)
                w.user_id,
                w.media_id AS show_id,
                w.added_at AS last_watched_at,
                TRUE AS new_season,
                te.id AS episode_id,
                COALESCE(te.air_date, sh.first_aired) AS air_date,
                te.want_status
            FROM watchlist_items w
            JOIN tv_shows sh ON sh.id = w.media_id AND sh.content_category = 'tv'
            JOIN tv_seasons ts ON ts.show_id = sh.id AND NOT ts.is_special
            JOIN tv_episodes te ON te.season_id = ts.id
            WHERE w.media_type = 'show'
              AND NOT EXISTS (
                  SELECT 1 FROM tv_watch_states ws
                  JOIN tv_episodes te2 ON te2.id = ws.episode_id
                  JOIN tv_seasons ts2 ON ts2.id = te2.season_id
                  WHERE ws.user_id = w.user_id AND ts2.show_id = w.media_id
                    AND ws.source <> 'stremio'
              )
              AND NOT EXISTS (
                  SELECT 1 FROM tv_watch_states ws
                  WHERE ws.user_id = w.user_id AND ws.episode_id = te.id AND ws.watched
              )
            ORDER BY w.user_id, w.media_id, ts.season_sort_order, te.episode_sort_order
        )
        SELECT n.user_id AS "user_id!", n.episode_id AS "episode_id!",
               disk.since IS NOT NULL AS "on_disk!",
               n.want_status = 'none' OR n.air_date < CURRENT_DATE AS "streams!",
               COALESCE(disk.since > n.last_watched_at, FALSE)
                   AND n.air_date >= n.last_watched_at::date
                   AND n.air_date >= CURRENT_DATE - $1::int
                   AND NOT EXISTS (
                       SELECT 1 FROM stream_ready_notices sn
                       WHERE sn.user_id = n.user_id AND sn.entity_id = n.episode_id
                   ) AS "news!",
               n.listed AS "listed!"
        FROM (SELECT *, FALSE AS listed FROM following
              UNION ALL
              SELECT *, TRUE FROM listed) n
        CROSS JOIN LATERAL (
            SELECT MIN(c.completed_at) AS since
            FROM debrid_stream_sessions s
            JOIN debrid_cache_files c ON c.file_path = s.cache_path
            WHERE s.media_type = 'episode' AND s.media_id = n.episode_id
        ) disk
        WHERE n.air_date <= CURRENT_DATE + $2::int
          AND CASE WHEN n.listed
              THEN GREATEST(n.last_watched_at, n.air_date::timestamptz)
                   >= NOW() - make_interval(days => $3)
              ELSE n.last_watched_at >= NOW() - INTERVAL '14 days'
                   OR (n.new_season AND n.air_date >= CURRENT_DATE - 30)
          END
          AND NOT EXISTS (
              SELECT 1 FROM up_next_dismissals d
              WHERE d.user_id = n.user_id AND d.kind = 'show' AND d.target = n.show_id::text
                AND d.dismissed_at >= n.last_watched_at
          )
          AND NOT EXISTS (
              SELECT 1 FROM tv_episode_file_episodes fe
              JOIN tv_episode_files f ON f.id = fe.episode_file_id
              WHERE fe.episode_id = n.episode_id AND f.available
          )
          AND NOT EXISTS (
              SELECT 1 FROM tv_watch_states ws
              WHERE ws.user_id = n.user_id AND ws.episode_id = n.episode_id
                AND ws.position_seconds >= 60
          )
        ORDER BY n.episode_id, n.listed, n.last_watched_at DESC
        "#,
        NEWS_DAYS,
        EARLY_RELEASE_DAYS,
        WATCHLIST_DAYS,
    )
    .fetch_all(pool)
    .await?)
}

/// Which of these episodes have a whole debrid download on disk.
pub async fn on_disk(pool: &PgPool, episode_ids: &[Uuid]) -> Result<HashSet<Uuid>> {
    let found = sqlx::query_scalar!(
        r#"SELECT id AS "id!" FROM UNNEST($1::uuid[]) AS id WHERE debrid_episode_on_disk(id)"#,
        episode_ids,
    )
    .fetch_all(pool)
    .await?;
    Ok(found.into_iter().collect())
}

/// The next episode after this one, when it may be preloaded and `job_type` is due to try it.
pub async fn preload_due(pool: &PgPool, job_type: &str, after: Uuid) -> Result<Option<Uuid>> {
    let Some(next) = super::tv_episodes::next_episode_to_preload(pool, after).await? else {
        return Ok(None);
    };
    Ok(retry_due(pool, job_type, &[next])
        .await?
        .contains(&next)
        .then_some(next))
}

/// Which of these episodes and films may be queued again. A job still alive holds its title for
/// as long as it heartbeats; one that downloaded holds it for the long interval; one that
/// found nothing or failed holds it for an interval set by how recently the title came out.
pub async fn retry_due(pool: &PgPool, job_type: &str, media_ids: &[Uuid]) -> Result<HashSet<Uuid>> {
    let due = sqlx::query_scalar!(
        r#"
        SELECT t.id AS "id!"
        FROM (SELECT id, air_date AS out_on FROM tv_episodes WHERE id = ANY($1)
              UNION ALL
              SELECT id, movie_home_release(release_dates, release_date)
              FROM movies WHERE id = ANY($1)) t
        WHERE NOT EXISTS (
              SELECT 1 FROM job_status j
              WHERE j.job_type = $2
                AND t.id::text IN (j.payload->>'episode_id', j.payload->>'movie_id')
                AND CASE
                    WHEN j.status IN ('pending', 'running', 'retrying')
                        THEN COALESCE(j.updated_at, j.created_at)
                             > NOW() - $5::float8 * INTERVAL '1 hour'
                    WHEN j.status = 'completed' AND j.result->>'skipped' IS NULL
                        THEN COALESCE(j.completed_at, j.created_at)
                             > NOW() - $5::float8 * INTERVAL '1 hour'
                    ELSE COALESCE(j.completed_at, j.created_at) > NOW()
                         - CASE WHEN t.out_on BETWEEN CURRENT_DATE - $3::int AND CURRENT_DATE
                                THEN $4::float8 ELSE $5::float8 END * INTERVAL '1 hour'
                END
          )
        "#,
        media_ids,
        job_type,
        RECENT_AIR_DAYS,
        RECENT_RETRY_HOURS,
        RETRY_HOURS,
    )
    .fetch_all(pool)
    .await?;
    Ok(due.into_iter().collect())
}

//! The linked Plex server, who is linked to whom, and what each pair last agreed on.

use std::collections::HashMap;

use serde::Serialize;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use super::Result;

#[derive(Debug, Clone)]
pub struct Server {
    pub id: Uuid,
    pub base_url: String,
    pub admin_token: String,
    pub machine_id: String,
    pub webhook_secret: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Link {
    pub user_id: Uuid,
    pub plex_user_id: i64,
    pub plex_account_id: i64,
    pub plex_title: String,
    #[serde(skip)]
    pub token: String,
    #[serde(with = "time::serde::rfc3339::option")]
    pub last_synced_at: Option<OffsetDateTime>,
    pub last_error: Option<String>,
    #[serde(skip)]
    pub pending_since: Option<OffsetDateTime>,
    #[serde(skip)]
    pub changed_at: Option<OffsetDateTime>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Title {
    Movie(Uuid),
    Episode(Uuid),
}

impl Title {
    fn id(self) -> Uuid {
        match self {
            Self::Movie(id) | Self::Episode(id) => id,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct KobblerState {
    pub state: WatchState,
    pub updated_at: OffsetDateTime,
}

pub struct MovieEntry {
    pub id: Uuid,
    pub file_path: Option<String>,
    pub tmdb_id: Option<String>,
    pub imdb_id: Option<String>,
}

pub struct EpisodeEntry {
    pub id: Uuid,
    pub file_path: Option<String>,
    pub season: String,
    pub episode: String,
    pub show_tmdb_id: Option<String>,
    pub show_tvdb_id: Option<String>,
    pub show_imdb_id: Option<String>,
}

pub async fn get_server(pool: &PgPool) -> Result<Option<Server>> {
    Ok(sqlx::query_as!(
        Server,
        "SELECT id, base_url, admin_token, machine_id, webhook_secret FROM plex_servers"
    )
    .fetch_optional(pool)
    .await?)
}

/// Pointing kobbler at a different Plex server forgets every link: their tokens belong to the
/// old one.
pub async fn upsert_server(
    pool: &PgPool,
    base_url: &str,
    admin_token: &str,
    machine_id: &str,
    webhook_secret: &str,
) -> Result<()> {
    let mut tx = pool.begin().await?;
    let previous = sqlx::query_scalar!("SELECT machine_id FROM plex_servers")
        .fetch_optional(&mut *tx)
        .await?;
    if previous.is_some_and(|m| m != machine_id) {
        sqlx::query!("DELETE FROM plex_links")
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query!(
        r#"
        INSERT INTO plex_servers (id, base_url, admin_token, machine_id, webhook_secret)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT ((TRUE)) DO UPDATE SET
            base_url = EXCLUDED.base_url,
            admin_token = EXCLUDED.admin_token,
            machine_id = EXCLUDED.machine_id,
            updated_at = NOW()
        "#,
        Uuid::now_v7(),
        base_url,
        admin_token,
        machine_id,
        webhook_secret,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn delete_server(pool: &PgPool) -> Result<()> {
    let mut tx = pool.begin().await?;
    sqlx::query!("DELETE FROM plex_links")
        .execute(&mut *tx)
        .await?;
    sqlx::query!("DELETE FROM plex_servers")
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn list_links(pool: &PgPool) -> Result<Vec<Link>> {
    Ok(sqlx::query_as!(
        Link,
        r#"
        SELECT user_id, plex_user_id, plex_account_id, plex_title, token, last_synced_at,
               last_error, pending_since, changed_at
        FROM plex_links
        ORDER BY created_at
        "#
    )
    .fetch_all(pool)
    .await?)
}

/// Relinking a person starts their sync over: the agreed states were with the old account.
pub async fn upsert_link(
    pool: &PgPool,
    user_id: Uuid,
    plex_user_id: i64,
    plex_account_id: i64,
    plex_title: &str,
    token: &str,
) -> Result<()> {
    let mut tx = pool.begin().await?;
    sqlx::query!(
        "DELETE FROM plex_links WHERE user_id = $1 OR plex_user_id = $2",
        user_id,
        plex_user_id
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        r#"
        INSERT INTO plex_links (user_id, plex_user_id, plex_account_id, plex_title, token)
        VALUES ($1, $2, $3, $4, $5)
        "#,
        user_id,
        plex_user_id,
        plex_account_id,
        plex_title,
        token,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn delete_link(pool: &PgPool, user_id: Uuid) -> Result<bool> {
    let done = sqlx::query!("DELETE FROM plex_links WHERE user_id = $1", user_id)
        .execute(pool)
        .await?;
    Ok(done.rows_affected() > 0)
}

/// `seen_change` is the latest kobbler change the sync started from; anything newer stays pending.
pub async fn record_link_sync(
    pool: &PgPool,
    user_id: Uuid,
    seen_change: Option<OffsetDateTime>,
    error: Option<&str>,
) -> Result<()> {
    sqlx::query!(
        r#"
        UPDATE plex_links
        SET last_synced_at = NOW(), last_error = $3,
            pending_since = CASE WHEN changed_at IS NOT DISTINCT FROM $2 THEN NULL
                                 ELSE pending_since END
        WHERE user_id = $1
        "#,
        user_id,
        seen_change,
        error
    )
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn movie_entries(pool: &PgPool) -> Result<Vec<MovieEntry>> {
    Ok(sqlx::query_as!(
        MovieEntry,
        r#"
        SELECT m.id AS "id!", mf.file_path AS "file_path?",
               m.identifiers->>'tmdb_id' AS tmdb_id, m.identifiers->>'imdb_id' AS imdb_id
        FROM movies m
        LEFT JOIN movie_files mf ON mf.movie_id = m.id
        ORDER BY (mf.id IS NULL), m.created_at
        "#
    )
    .fetch_all(pool)
    .await?)
}

pub async fn episode_entries(pool: &PgPool) -> Result<Vec<EpisodeEntry>> {
    Ok(sqlx::query_as!(
        EpisodeEntry,
        r#"
        SELECT te.id AS "id!", tef.file_path AS "file_path?",
               ts.season_identifier AS season, te.episode_identifier AS episode,
               s.identifiers->>'tmdb_id' AS show_tmdb_id,
               s.identifiers->>'tvdb_id' AS show_tvdb_id,
               s.identifiers->>'imdb_id' AS show_imdb_id
        FROM tv_episodes te
        JOIN tv_seasons ts ON ts.id = te.season_id
        JOIN tv_shows s ON s.id = ts.show_id
        LEFT JOIN tv_episode_file_episodes efe ON efe.episode_id = te.id
        LEFT JOIN tv_episode_files tef ON tef.id = efe.episode_file_id
        ORDER BY (tef.id IS NULL), te.created_at
        "#
    )
    .fetch_all(pool)
    .await?)
}

pub async fn kobbler_states(pool: &PgPool, user_id: Uuid) -> Result<HashMap<Title, KobblerState>> {
    let movies = sqlx::query!(
        "SELECT movie_id, watched, position_seconds, updated_at FROM movie_watch_states WHERE user_id = $1",
        user_id
    )
    .fetch_all(pool)
    .await?;
    let episodes = sqlx::query!(
        "SELECT episode_id, watched, position_seconds, updated_at FROM tv_watch_states WHERE user_id = $1",
        user_id
    )
    .fetch_all(pool)
    .await?;
    let movies = movies.into_iter().map(|r| {
        (
            Title::Movie(r.movie_id),
            KobblerState {
                state: WatchState::new(r.watched, r.position_seconds),
                updated_at: r.updated_at,
            },
        )
    });
    let episodes = episodes.into_iter().map(|r| {
        (
            Title::Episode(r.episode_id),
            KobblerState {
                state: WatchState::new(r.watched, r.position_seconds),
                updated_at: r.updated_at,
            },
        )
    });
    Ok(movies.chain(episodes).collect())
}

pub async fn baselines(pool: &PgPool, user_id: Uuid) -> Result<HashMap<Title, WatchState>> {
    let rows = sqlx::query!(
        r#"
        SELECT movie_id, episode_id, watched, position_seconds
        FROM plex_sync_baselines WHERE user_id = $1
        "#,
        user_id
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|r| {
            let title = match (r.movie_id, r.episode_id) {
                (Some(m), _) => Title::Movie(m),
                (None, Some(e)) => Title::Episode(e),
                (None, None) => return None,
            };
            Some((title, WatchState::new(r.watched, r.position_seconds)))
        })
        .collect())
}

/// Writes only what differs from the states already held: a sync covers the whole library every
/// half minute, and nearly every title agrees as it did before.
pub async fn replace_baselines(
    pool: &PgPool,
    user_id: Uuid,
    agreed: &HashMap<Title, WatchState>,
) -> Result<()> {
    let held = baselines(pool, user_id).await?;
    let wanted = |title: &Title| agreed.get(title).filter(|s| !s.is_empty());
    let stale: Vec<Uuid> = held
        .iter()
        .filter(|(title, state)| wanted(title) != Some(*state))
        .map(|(title, _)| title.id())
        .collect();
    let mut movie_ids = Vec::new();
    let mut episode_ids = Vec::new();
    let mut watched = Vec::new();
    let mut positions: Vec<Option<i32>> = Vec::new();
    for (title, state) in agreed
        .iter()
        .filter(|(title, state)| !state.is_empty() && held.get(*title) != Some(*state))
    {
        match title {
            Title::Movie(id) => {
                movie_ids.push(Some(*id));
                episode_ids.push(None);
            }
            Title::Episode(id) => {
                movie_ids.push(None);
                episode_ids.push(Some(*id));
            }
        }
        watched.push(state.watched);
        positions.push(state.position_seconds);
    }
    if stale.is_empty() && watched.is_empty() {
        return Ok(());
    }
    let mut tx = pool.begin().await?;
    sqlx::query!(
        "DELETE FROM plex_sync_baselines
         WHERE user_id = $1 AND COALESCE(movie_id, episode_id) = ANY($2)",
        user_id,
        &stale,
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        r#"
        INSERT INTO plex_sync_baselines (user_id, movie_id, episode_id, watched, position_seconds)
        SELECT $1, m, e, w, p
        FROM UNNEST($2::uuid[], $3::uuid[], $4::bool[], $5::int[]) AS t(m, e, w, p)
        "#,
        user_id,
        &movie_ids as &[Option<Uuid>],
        &episode_ids as &[Option<Uuid>],
        &watched,
        &positions as &[Option<i32>],
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Writes what Plex holds into kobbler's watch state, marked as having come from Plex. The row
/// is dated when it was played in Plex, not when it was synced: Up Next and Continue Watching
/// rank by that date, and old Plex history would otherwise all look like it happened today.
pub async fn set_kobbler_state(
    pool: &PgPool,
    user_id: Uuid,
    title: Title,
    state: WatchState,
    played_at: OffsetDateTime,
) -> Result<()> {
    let watched_at = state.watched.then_some(played_at);
    let mut tx = pool.begin().await?;
    sqlx::query_scalar!("SELECT set_config('kobbler.plex_sync', 'on', true)")
        .fetch_one(&mut *tx)
        .await?;
    match title {
        Title::Movie(movie_id) => {
            sqlx::query!(
                r#"
                INSERT INTO movie_watch_states (id, movie_id, user_id, watched, watched_at,
                                                position_seconds, source, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, 'plex', $7)
                ON CONFLICT (movie_id, user_id) DO UPDATE SET
                    watched = EXCLUDED.watched,
                    watched_at = EXCLUDED.watched_at,
                    position_seconds = EXCLUDED.position_seconds,
                    source = 'plex',
                    updated_at = $7
                "#,
                Uuid::now_v7(),
                movie_id,
                user_id,
                state.watched,
                watched_at,
                state.position_seconds,
                played_at,
            )
            .execute(&mut *tx)
            .await?;
        }
        Title::Episode(episode_id) => {
            sqlx::query!(
                r#"
                INSERT INTO tv_watch_states (id, episode_id, user_id, watched, watched_at,
                                             position_seconds, source, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, 'plex', $7)
                ON CONFLICT (episode_id, user_id) DO UPDATE SET
                    watched = EXCLUDED.watched,
                    watched_at = EXCLUDED.watched_at,
                    position_seconds = EXCLUDED.position_seconds,
                    source = 'plex',
                    updated_at = $7
                "#,
                Uuid::now_v7(),
                episode_id,
                user_id,
                state.watched,
                watched_at,
                state.position_seconds,
                played_at,
            )
            .execute(&mut *tx)
            .await?;
        }
    }
    tx.commit().await?;
    Ok(())
}

pub async fn show_ids_for_episodes(pool: &PgPool, episode_ids: &[Uuid]) -> Result<Vec<Uuid>> {
    Ok(sqlx::query_scalar!(
        r#"
        SELECT DISTINCT ts.show_id
        FROM tv_episodes te JOIN tv_seasons ts ON ts.id = te.season_id
        WHERE te.id = ANY($1)
        "#,
        episode_ids
    )
    .fetch_all(pool)
    .await?)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WatchState {
    pub watched: bool,
    pub position_seconds: Option<i32>,
}

impl WatchState {
    pub const EMPTY: Self = Self {
        watched: false,
        position_seconds: None,
    };

    /// A watched title's position is not synced: kobbler leaves the finishing position behind
    /// when it marks a title watched and Plex clears it, so comparing them would flap forever.
    pub fn new(watched: bool, position_seconds: Option<i32>) -> Self {
        Self {
            watched,
            position_seconds: position_seconds
                .filter(|&p| !watched && p >= POSITION_TOLERANCE_SECONDS),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.same(&Self::EMPTY)
    }

    pub fn same(&self, other: &Self) -> bool {
        self.watched == other.watched
            && match (self.position_seconds, other.position_seconds) {
                (None, None) => true,
                (Some(a), Some(b)) => (a - b).abs() < POSITION_TOLERANCE_SECONDS,
                _ => false,
            }
    }
}

/// Positions closer than this are the same position: Plex keeps milliseconds, kobbler seconds,
/// and players save on their own cadence.
pub const POSITION_TOLERANCE_SECONDS: i32 = 10;

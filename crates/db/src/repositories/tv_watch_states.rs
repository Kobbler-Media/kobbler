//! TV watch states repository operations.

use super::Result;
use sqlx::{Executor, Postgres};
use time::OffsetDateTime;
use uuid::Uuid;

// =============================================================================
// Types
// =============================================================================

/// Input for creating or updating a TV watch state.
#[derive(Debug)]
pub struct TvWatchStateInput {
    pub episode_id: Uuid,
    pub user_id: Uuid,
    /// `None` keeps what is stored, or starts as not watched.
    pub watched: Option<bool>,
    pub watched_at: Option<OffsetDateTime>,
    pub position_seconds: Option<i32>,
    /// `None` keeps what is stored, `Some(None)` clears it.
    pub rating: Option<Option<f64>>,
}

/// Row returned from tv_watch_states queries.
#[derive(Debug)]
pub struct TvWatchStateRow {
    pub id: Uuid,
    pub episode_id: Uuid,
    pub user_id: Uuid,
    pub watched: bool,
    pub watched_at: Option<OffsetDateTime>,
    pub position_seconds: Option<i32>,
    pub rating: Option<f64>,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
}

// =============================================================================
// Operations
// =============================================================================

/// Get a watch state for a specific episode and user.
pub async fn get<'e, E>(exec: E, episode_id: Uuid, user_id: Uuid) -> Result<Option<TvWatchStateRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let row = sqlx::query!(
        r#"
        SELECT id, episode_id, user_id, watched, watched_at,
               position_seconds, rating, created_at, updated_at
        FROM tv_watch_states
        WHERE episode_id = $1 AND user_id = $2
        "#,
        episode_id,
        user_id,
    )
    .fetch_optional(exec)
    .await?;

    Ok(row.map(|r| TvWatchStateRow {
        id: r.id,
        episode_id: r.episode_id,
        user_id: r.user_id,
        watched: r.watched,
        watched_at: r.watched_at,
        position_seconds: r.position_seconds,
        rating: r.rating,
        created_at: r.created_at,
        updated_at: r.updated_at,
    }))
}

/// Upsert a watch state (insert or update on conflict of episode_id + user_id).
pub async fn upsert<'e, E>(exec: E, input: TvWatchStateInput) -> Result<Uuid>
where
    E: Executor<'e, Database = Postgres>,
{
    let id = Uuid::now_v7();

    let row = sqlx::query_scalar!(
        r#"
        INSERT INTO tv_watch_states (id, episode_id, user_id, watched, watched_at,
                                     position_seconds, rating)
        VALUES ($1, $2, $3, COALESCE($4::bool, FALSE), $5, $6, $7)
        ON CONFLICT (episode_id, user_id)
        DO UPDATE SET
            -- A rating alone is not a play, so an import stays an import.
            source = CASE WHEN $4::bool IS NULL AND $6::int IS NULL THEN tv_watch_states.source ELSE 'local' END,
            watched = COALESCE($4::bool, tv_watch_states.watched),
            watched_at = COALESCE(EXCLUDED.watched_at, tv_watch_states.watched_at),
            position_seconds = COALESCE(EXCLUDED.position_seconds, tv_watch_states.position_seconds),
            rating = CASE WHEN $8 THEN EXCLUDED.rating ELSE tv_watch_states.rating END,
            updated_at = NOW()
        RETURNING id
        "#,
        id,
        input.episode_id,
        input.user_id,
        input.watched,
        input.watched_at,
        input.position_seconds,
        input.rating.flatten(),
        input.rating.is_some(),
    )
    .fetch_one(exec)
    .await?;

    Ok(row)
}

/// Fetch all watch states for a show's episodes (for a given user).
/// Joins through tv_episodes → tv_seasons to find episodes belonging to the show.
pub async fn list_for_show<'e, E>(
    exec: E,
    show_id: Uuid,
    user_id: Uuid,
) -> Result<Vec<TvWatchStateRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        r#"
        SELECT ws.id, ws.episode_id, ws.user_id, ws.watched, ws.watched_at,
               ws.position_seconds, ws.rating, ws.created_at, ws.updated_at
        FROM tv_watch_states ws
        JOIN tv_episodes e ON e.id = ws.episode_id
        JOIN tv_seasons s ON s.id = e.season_id
        WHERE s.show_id = $1 AND ws.user_id = $2
        "#,
        show_id,
        user_id,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| TvWatchStateRow {
            id: r.id,
            episode_id: r.episode_id,
            user_id: r.user_id,
            watched: r.watched,
            watched_at: r.watched_at,
            position_seconds: r.position_seconds,
            rating: r.rating,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
        .collect())
}

/// Of `show_ids`, the shows whose every library episode (specials aside) the user has
/// watched. Episodes without a file don't count: a show is caught up with what is here.
pub async fn fully_watched_shows<'e, E>(
    exec: E,
    show_ids: &[Uuid],
    user_id: Uuid,
) -> Result<std::collections::HashSet<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let ids = sqlx::query_scalar!(
        r#"
        SELECT s.show_id
        FROM tv_episodes e
        JOIN tv_seasons s ON s.id = e.season_id
        LEFT JOIN tv_watch_states ws ON ws.episode_id = e.id AND ws.user_id = $2
        WHERE s.show_id = ANY($1) AND s.is_special = FALSE
          AND EXISTS (SELECT 1 FROM tv_episode_file_episodes efe WHERE efe.episode_id = e.id)
        GROUP BY s.show_id
        HAVING BOOL_AND(COALESCE(ws.watched, FALSE))
        "#,
        show_ids,
        user_id,
    )
    .fetch_all(exec)
    .await?;
    Ok(ids.into_iter().collect())
}

/// Fetch all watch states for a season's episodes (for a given user).
pub async fn list_for_season<'e, E>(
    exec: E,
    season_id: Uuid,
    user_id: Uuid,
) -> Result<Vec<TvWatchStateRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        r#"
        SELECT ws.id, ws.episode_id, ws.user_id, ws.watched, ws.watched_at,
               ws.position_seconds, ws.rating, ws.created_at, ws.updated_at
        FROM tv_watch_states ws
        JOIN tv_episodes e ON e.id = ws.episode_id
        WHERE e.season_id = $1 AND ws.user_id = $2
        "#,
        season_id,
        user_id,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| TvWatchStateRow {
            id: r.id,
            episode_id: r.episode_id,
            user_id: r.user_id,
            watched: r.watched,
            watched_at: r.watched_at,
            position_seconds: r.position_seconds,
            rating: r.rating,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
        .collect())
}

/// Bulk mark all episodes in a show as watched for a user.
/// Uses a single INSERT ... SELECT ON CONFLICT to upsert all episode watch states.
/// Returns the list of affected episode IDs.
pub async fn bulk_mark_show_watched<'e, E>(
    exec: E,
    show_id: Uuid,
    user_id: Uuid,
    watched_at: OffsetDateTime,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar::<_, Uuid>(
        r#"
        INSERT INTO tv_watch_states (id, episode_id, user_id, watched, watched_at, position_seconds)
        SELECT gen_random_uuid(), e.id, $1, TRUE, $2, NULL
        FROM tv_episodes e
        JOIN tv_seasons s ON s.id = e.season_id
        WHERE s.show_id = $3
        ON CONFLICT (episode_id, user_id)
        DO UPDATE SET
            source = 'local',
            watched = TRUE,
            watched_at = $2,
            position_seconds = NULL,
            updated_at = NOW()
        RETURNING episode_id
        "#,
    )
    .bind(user_id)
    .bind(watched_at)
    .bind(show_id)
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Bulk mark all episodes in a show as unwatched for a user, clearing saved positions too
/// so the show starts over. Returns only the episodes that were watched.
pub async fn bulk_mark_show_unwatched<'e, E>(
    exec: E,
    show_id: Uuid,
    user_id: Uuid,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar::<_, Uuid>(
        r#"
        WITH cleared AS (
            UPDATE tv_watch_states ws
            SET watched = FALSE, watched_at = NULL, position_seconds = NULL, updated_at = NOW()
            FROM tv_episodes e
            JOIN tv_seasons s ON s.id = e.season_id
            WHERE ws.episode_id = e.id AND s.show_id = $1 AND ws.user_id = $2 AND (ws.watched OR ws.position_seconds IS NOT NULL)
            RETURNING ws.episode_id, OLD.watched AS was_watched
        )
        SELECT episode_id FROM cleared WHERE was_watched
        "#,
    )
    .bind(show_id)
    .bind(user_id)
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Bulk mark all episodes in a season as watched for a user.
/// Returns the list of affected episode IDs.
pub async fn bulk_mark_season_watched<'e, E>(
    exec: E,
    season_id: Uuid,
    user_id: Uuid,
    watched_at: OffsetDateTime,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar::<_, Uuid>(
        r#"
        INSERT INTO tv_watch_states (id, episode_id, user_id, watched, watched_at, position_seconds)
        SELECT gen_random_uuid(), e.id, $1, TRUE, $2, NULL
        FROM tv_episodes e
        WHERE e.season_id = $3
        ON CONFLICT (episode_id, user_id)
        DO UPDATE SET
            source = 'local',
            watched = TRUE,
            watched_at = $2,
            position_seconds = NULL,
            updated_at = NOW()
        RETURNING episode_id
        "#,
    )
    .bind(user_id)
    .bind(watched_at)
    .bind(season_id)
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Marks every non-special episode of a show that sorts before (season, episode) watched.
pub async fn bulk_mark_earlier_watched<'e, E>(
    exec: E,
    show_id: Uuid,
    season_sort_order: i32,
    episode_sort_order: i32,
    user_id: Uuid,
    watched_at: OffsetDateTime,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar!(
        r#"
        INSERT INTO tv_watch_states (id, episode_id, user_id, watched, watched_at, position_seconds)
        SELECT gen_random_uuid(), e.id, $1, TRUE, $2, NULL
        FROM tv_episodes e
        JOIN tv_seasons s ON s.id = e.season_id
        WHERE s.show_id = $3
          AND NOT s.is_special
          AND (s.season_sort_order, e.episode_sort_order) < ($4, $5)
        ON CONFLICT (episode_id, user_id)
        DO UPDATE SET
            source = 'local',
            watched = TRUE,
            watched_at = $2,
            position_seconds = NULL,
            updated_at = NOW()
        RETURNING episode_id
        "#,
        user_id,
        watched_at,
        show_id,
        season_sort_order,
        episode_sort_order,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Bulk mark all episodes in a season as unwatched for a user, clearing saved positions too.
/// Returns only the episodes that were watched.
pub async fn bulk_mark_season_unwatched<'e, E>(
    exec: E,
    season_id: Uuid,
    user_id: Uuid,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar::<_, Uuid>(
        r#"
        WITH cleared AS (
            UPDATE tv_watch_states ws
            SET watched = FALSE, watched_at = NULL, position_seconds = NULL, updated_at = NOW()
            FROM tv_episodes e
            WHERE ws.episode_id = e.id AND e.season_id = $1 AND ws.user_id = $2 AND (ws.watched OR ws.position_seconds IS NOT NULL)
            RETURNING ws.episode_id, OLD.watched AS was_watched
        )
        SELECT episode_id FROM cleared WHERE was_watched
        "#,
    )
    .bind(season_id)
    .bind(user_id)
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Bulk mark an explicit set of episodes as watched for a user.
/// Returns the affected episode IDs.
pub async fn bulk_mark_episodes_watched<'e, E>(
    exec: E,
    episode_ids: &[Uuid],
    user_id: Uuid,
    watched_at: OffsetDateTime,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar!(
        r#"
        INSERT INTO tv_watch_states (id, episode_id, user_id, watched, watched_at, position_seconds)
        SELECT gen_random_uuid(), e.id, $1, TRUE, $2, NULL
        FROM tv_episodes e
        WHERE e.id = ANY($3)
        ON CONFLICT (episode_id, user_id)
        DO UPDATE SET
            source = 'local',
            watched = TRUE,
            watched_at = $2,
            position_seconds = NULL,
            updated_at = NOW()
        RETURNING episode_id
        "#,
        user_id,
        watched_at,
        episode_ids,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Bulk mark an explicit set of episodes as unwatched for a user.
/// Only touches rows that are currently watched. Returns the affected episode IDs.
pub async fn bulk_mark_episodes_unwatched<'e, E>(
    exec: E,
    episode_ids: &[Uuid],
    user_id: Uuid,
) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_scalar!(
        r#"
        UPDATE tv_watch_states
        SET watched = FALSE, watched_at = NULL, position_seconds = NULL, updated_at = NOW()
        WHERE episode_id = ANY($1) AND user_id = $2 AND watched = TRUE
        RETURNING episode_id
        "#,
        episode_ids,
        user_id,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows)
}

/// Update only the position_seconds field, preserving all other fields.
/// Creates the row if it doesn't exist (with watched = false).
pub async fn update_position<'e, E>(
    exec: E,
    episode_id: Uuid,
    user_id: Uuid,
    position_seconds: i32,
) -> Result<Uuid>
where
    E: Executor<'e, Database = Postgres>,
{
    let id = Uuid::now_v7();

    let row = sqlx::query_scalar!(
        r#"
        INSERT INTO tv_watch_states (id, episode_id, user_id, watched, position_seconds)
        VALUES ($1, $2, $3, FALSE, $4)
        ON CONFLICT (episode_id, user_id)
        DO UPDATE SET
            source = 'local',
            position_seconds = EXCLUDED.position_seconds,
            updated_at = NOW()
        RETURNING id
        "#,
        id,
        episode_id,
        user_id,
        position_seconds,
    )
    .fetch_one(exec)
    .await?;

    Ok(row)
}

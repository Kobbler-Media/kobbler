//! Kids profiles: what a profile flagged `users.is_kids` may see and play.
//!
//! The rule itself lives in SQL (`kids_allowed()`, migration 0183) so a list query and a
//! single-title check can never disagree.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde_json::json;
use sqlx::PgPool;
use std::collections::HashSet;
use uuid::Uuid;

/// `alias` is the movies or tv_shows row in scope of the query the predicate goes into.
pub fn allowed_sql(alias: &str) -> String {
    format!("kids_allowed({alias}.kids_override, {alias}.content_rating)")
}

pub async fn movie_allowed(pool: &PgPool, movie_id: Uuid) -> sqlx::Result<bool> {
    sqlx::query_scalar::<_, bool>(
        "SELECT kids_allowed(kids_override, content_rating) FROM movies WHERE id = $1",
    )
    .bind(movie_id)
    .fetch_optional(pool)
    .await
    .map(|allowed| allowed.unwrap_or(false))
}

pub async fn show_allowed(pool: &PgPool, show_id: Uuid) -> sqlx::Result<bool> {
    sqlx::query_scalar::<_, bool>(
        "SELECT kids_allowed(kids_override, content_rating) FROM tv_shows WHERE id = $1",
    )
    .bind(show_id)
    .fetch_optional(pool)
    .await
    .map(|allowed| allowed.unwrap_or(false))
}

pub async fn episode_allowed(pool: &PgPool, episode_id: Uuid) -> sqlx::Result<bool> {
    sqlx::query_scalar::<_, bool>(
        "SELECT kids_allowed(sh.kids_override, sh.content_rating)
         FROM tv_episodes e
         JOIN tv_seasons s ON s.id = e.season_id
         JOIN tv_shows sh ON sh.id = s.show_id
         WHERE e.id = $1",
    )
    .bind(episode_id)
    .fetch_optional(pool)
    .await
    .map(|allowed| allowed.unwrap_or(false))
}

#[derive(Clone, Copy)]
pub enum Title {
    Movie(Uuid),
    Show(Uuid),
    Episode(Uuid),
}

/// A blocked title answers a Kids profile exactly as a missing one does, so a guessed or
/// shared id tells it nothing.
pub enum Hidden {
    Blocked(&'static str),
    Db(sqlx::Error),
}

pub async fn require_visible(pool: &PgPool, is_kids: bool, title: Title) -> Result<(), Hidden> {
    if !is_kids {
        return Ok(());
    }
    let (allowed, missing) = match title {
        Title::Movie(id) => (movie_allowed(pool, id).await, "Movie not found"),
        Title::Show(id) => (show_allowed(pool, id).await, "Show not found"),
        Title::Episode(id) => (episode_allowed(pool, id).await, "Episode not found"),
    };
    match allowed {
        Ok(true) => Ok(()),
        Ok(false) => Err(Hidden::Blocked(missing)),
        Err(e) => Err(Hidden::Db(e)),
    }
}

impl IntoResponse for Hidden {
    fn into_response(self) -> Response {
        match self {
            Hidden::Blocked(missing) => {
                (StatusCode::NOT_FOUND, Json(json!({ "error": missing }))).into_response()
            }
            Hidden::Db(e) => {
                tracing::error!(error = %e, "Kids access check failed");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": "database error" })),
                )
                    .into_response()
            }
        }
    }
}

pub async fn movie_file_allowed(pool: &PgPool, file_id: Uuid) -> sqlx::Result<bool> {
    sqlx::query_scalar::<_, bool>(
        "SELECT kids_allowed(m.kids_override, m.content_rating)
         FROM movie_files f JOIN movies m ON m.id = f.movie_id
         WHERE f.id = $1",
    )
    .bind(file_id)
    .fetch_optional(pool)
    .await
    .map(|allowed| allowed.unwrap_or(false))
}

/// An episode file can hold several episodes; it plays only if every show it belongs to is allowed.
pub async fn episode_file_allowed(pool: &PgPool, file_id: Uuid) -> sqlx::Result<bool> {
    sqlx::query_scalar::<_, bool>(
        "SELECT COALESCE(bool_and(kids_allowed(sh.kids_override, sh.content_rating)), FALSE)
         FROM tv_episode_file_episodes efe
         JOIN tv_episodes e ON e.id = efe.episode_id
         JOIN tv_seasons s ON s.id = e.season_id
         JOIN tv_shows sh ON sh.id = s.show_id
         WHERE efe.episode_file_id = $1",
    )
    .bind(file_id)
    .fetch_one(pool)
    .await
}

pub async fn allowed_movie_ids(pool: &PgPool, ids: &[Uuid]) -> sqlx::Result<HashSet<Uuid>> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM movies WHERE id = ANY($1) AND kids_allowed(kids_override, content_rating)",
    )
    .bind(ids)
    .fetch_all(pool)
    .await
    .map(HashSet::from_iter)
}

pub async fn allowed_show_ids(pool: &PgPool, ids: &[Uuid]) -> sqlx::Result<HashSet<Uuid>> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM tv_shows WHERE id = ANY($1) AND kids_allowed(kids_override, content_rating)",
    )
    .bind(ids)
    .fetch_all(pool)
    .await
    .map(HashSet::from_iter)
}

pub async fn allowed_episode_ids(pool: &PgPool, ids: &[Uuid]) -> sqlx::Result<HashSet<Uuid>> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT e.id FROM tv_episodes e
         JOIN tv_seasons s ON s.id = e.season_id
         JOIN tv_shows sh ON sh.id = s.show_id
         WHERE e.id = ANY($1) AND kids_allowed(sh.kids_override, sh.content_rating)",
    )
    .bind(ids)
    .fetch_all(pool)
    .await
    .map(HashSet::from_iter)
}

/// A title outside the library has no rating we hold. It is fine for a Kids profile only
/// when the kids-filtered TMDB queries put it on one of their Discover shelves, when it
/// is in the library under a TMDB id the rule allows, or when it is on Stremio Continue
/// Watching with a TMDB rating the rule allows (and the library has not judged it).
pub async fn discover_title_allowed(
    pool: &PgPool,
    media_type: &str,
    tmdb_id: &str,
) -> sqlx::Result<bool> {
    let title = (media_type.to_string(), tmdb_id.to_string());
    Ok(!discover_titles_allowed(pool, std::slice::from_ref(&title))
        .await?
        .is_empty())
}

/// [`discover_title_allowed`] for many `(media_type, tmdb_id)` pairs in one query; returns the
/// allowed ones, with `media_type` normalised to `movie` or `tv`.
pub async fn discover_titles_allowed(
    pool: &PgPool,
    titles: &[(String, String)],
) -> sqlx::Result<HashSet<(String, String)>> {
    let (media_types, tmdb_ids): (Vec<String>, Vec<String>) = titles
        .iter()
        .map(|(media_type, tmdb_id)| {
            let media_type = if media_type == "movie" { "movie" } else { "tv" };
            (media_type.to_string(), tmdb_id.clone())
        })
        .unzip();
    let rows = sqlx::query_as::<_, (String, String)>(
        r#"SELECT t.media_type, t.tmdb_id
           FROM unnest($1::text[], $2::text[]) AS t(media_type, tmdb_id)
           WHERE EXISTS (
               SELECT 1 FROM metadata_cache mc,
                    jsonb_array_elements(mc.response->'items') item
               WHERE mc.provider_type = 'discover' AND mc.expires_at > NOW()
                 AND COALESCE((mc.response->>'kids')::boolean, FALSE)
                 AND item->>'media_type' = t.media_type
                 AND item->>'provider' = 'tmdb' AND item->>'provider_id' = t.tmdb_id
           ) OR EXISTS (
               SELECT 1 FROM movies
               WHERE t.media_type = 'movie' AND identifiers->>'tmdb_id' = t.tmdb_id
                 AND kids_allowed(kids_override, content_rating)
           ) OR EXISTS (
               SELECT 1 FROM tv_shows
               WHERE t.media_type = 'tv' AND identifiers->>'tmdb_id' = t.tmdb_id
                 AND kids_allowed(kids_override, content_rating)
           ) OR (
               EXISTS (
                   SELECT 1 FROM stremio_continue_items
                   WHERE media_type = t.media_type AND tmdb_id = t.tmdb_id
                     AND kids_allowed(NULL, content_rating)
               )
               AND NOT EXISTS (
                   SELECT 1 FROM movies
                   WHERE t.media_type = 'movie' AND identifiers->>'tmdb_id' = t.tmdb_id
               )
               AND NOT EXISTS (
                   SELECT 1 FROM tv_shows
                   WHERE t.media_type = 'tv' AND identifiers->>'tmdb_id' = t.tmdb_id
               )
           )"#,
    )
    .bind(&media_types)
    .bind(&tmdb_ids)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().collect())
}

/// Books carry no rating and are open to Kids profiles; a notification about nothing in
/// particular is too. Anything else unknown is not.
pub async fn entity_allowed(
    pool: &PgPool,
    entity_type: Option<&str>,
    entity_id: Option<Uuid>,
) -> sqlx::Result<bool> {
    match (entity_type, entity_id) {
        (Some("movie"), Some(id)) => movie_allowed(pool, id).await,
        (Some("show"), Some(id)) => show_allowed(pool, id).await,
        (Some("episode"), Some(id)) => episode_allowed(pool, id).await,
        (Some("book"), _) | (None, None) => Ok(true),
        _ => Ok(false),
    }
}

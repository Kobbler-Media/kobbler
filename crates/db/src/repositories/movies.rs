//! Movie repository operations.

use super::library_facets::{self, LibraryFacets, Scope};
use super::list_sort::ListSort;
use super::storage_usage::LibraryKind;
use super::{PaginationDirection, Result, normalize_video_rating};
use crate::images::ImageMap;
use kobbler_core::release_dates::ReleaseDatesByRegion;
use serde_json::Value;
use sqlx::{Executor, PgPool, Postgres, Row};
use time::OffsetDateTime;
use uuid::Uuid;

// =============================================================================
// Types
// =============================================================================

/// Input for creating a movie.
#[derive(Debug, Default)]
pub struct MovieInput {
    pub title: String,
    pub sort_title: Option<String>,
    pub original_title: Option<String>,
    pub year: Option<i32>,
    pub runtime: Option<i32>,
    pub description: Option<String>,
    pub tagline: Option<String>,
    pub images: Option<ImageMap>,
    pub identifiers: Option<Value>,
    pub genres: Option<Vec<String>>,
    pub rating: Option<f64>,
    pub rating_count: Option<i32>,
    pub content_rating: Option<String>,
    pub release_date: Option<time::Date>,
    pub is_released: Option<bool>,
    pub quality_profile_id: Option<Uuid>,
    pub preferred_languages: Option<Vec<String>>,
    pub media_root_id: Option<Uuid>,
    pub streamed_at: Option<time::OffsetDateTime>,
}

/// Input for updating a movie. All fields optional.
#[derive(Debug, Default)]
pub struct MovieUpdate {
    pub title: Option<String>,
    pub sort_title: Option<String>,
    pub original_title: Option<String>,
    pub year: Option<i32>,
    pub runtime: Option<i32>,
    pub description: Option<String>,
    pub tagline: Option<String>,
    pub images: Option<ImageMap>,
    pub identifiers: Option<Value>,
    pub genres: Option<Vec<String>>,
    pub rating: Option<f64>,
    pub rating_count: Option<i32>,
    pub content_rating: Option<String>,
    pub release_date: Option<time::Date>,
    pub release_dates: Option<ReleaseDatesByRegion>,
    pub is_released: Option<bool>,
    pub alternate_titles: Option<Vec<String>>,
    pub quality_profile_id: Option<Option<Uuid>>,
    pub preferred_languages: Option<Option<Vec<String>>>,
    pub media_root_id: Option<Option<Uuid>>,
    pub streamed_at: Option<time::OffsetDateTime>,
}

/// Lightweight movie row for listings.
#[derive(Debug)]
pub struct MovieRow {
    pub id: Uuid,
    pub title: String,
    pub sort_title: Option<String>,
    pub year: Option<i32>,
    pub runtime: Option<i32>,
    pub rating: Option<f64>,
    pub images: ImageMap,
    pub identifiers: Value,
    pub is_in_library: bool,
    pub want_status: String,
    pub release_date: Option<time::Date>,
    pub quality_profile_id: Option<Uuid>,
    pub preferred_languages: Option<Vec<String>>,
    pub alternate_titles: Option<Vec<String>>,
    pub media_root_id: Option<Uuid>,
    pub streamed_at: Option<OffsetDateTime>,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
}

/// Full movie detail including cast and crew.
#[derive(Debug)]
pub struct MovieDetail {
    pub id: Uuid,
    pub title: String,
    pub sort_title: Option<String>,
    pub original_title: Option<String>,
    pub year: Option<i32>,
    pub runtime: Option<i32>,
    pub description: Option<String>,
    pub tagline: Option<String>,
    pub images: ImageMap,
    pub identifiers: Value,
    pub genres: Option<Vec<String>>,
    pub rating: Option<f64>,
    pub rating_count: Option<i32>,
    pub content_rating: Option<String>,
    pub kids_override: Option<bool>,
    pub kids_allowed: bool,
    pub release_date: Option<time::Date>,
    pub release_dates: ReleaseDatesByRegion,
    pub is_released: Option<bool>,
    pub quality_profile_id: Option<Uuid>,
    pub preferred_languages: Option<Vec<String>>,
    pub media_root_id: Option<Uuid>,
    pub alternate_titles: Vec<String>,
    pub is_in_library: bool,
    pub want_status: String,
    pub streamed_at: Option<OffsetDateTime>,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
    pub cast: Vec<CastRow>,
    pub crew: Vec<CrewRow>,
}

/// Filters for movie listing.
#[derive(Debug, Clone, Default)]
pub struct MovieListFilters {
    pub want_status: Option<String>,
    /// Asked for and still being chased, whichever stage that is at.
    pub wanted: Option<bool>,
    pub is_in_library: Option<bool>,
    pub search: Option<String>,
    pub limit: i64,
    pub cursor_title: Option<String>,
    pub cursor_id: Option<Uuid>,
    pub direction: PaginationDirection,
    /// Include the cursor row itself in the result instead of paging past it.
    pub cursor_inclusive: bool,
    /// Whose watching a watched order goes by; everyone's when `None`.
    pub watched_by: Option<Uuid>,
    /// Rows to skip under every order but title, which pages by cursor instead.
    pub offset: i64,
    /// "title" (default) or a [`ListSort`].
    pub sort: Option<ListSort>,
    pub genre: Option<String>,
    pub kids_only: bool,
}

/// Cast input for replace_cast.
#[derive(Debug)]
pub struct CastInput {
    pub person_id: Uuid,
    pub character_name: Option<String>,
    pub cast_order: Option<i32>,
}

/// Crew input for replace_crew.
#[derive(Debug)]
pub struct CrewInput {
    pub person_id: Uuid,
    pub department: String,
    pub job: String,
}

/// Cast row from joined queries.
#[derive(Debug)]
pub struct CastRow {
    pub id: Uuid,
    pub person_id: Uuid,
    pub person_name: String,
    pub person_image_url: Option<String>,
    pub character_name: Option<String>,
    pub cast_order: Option<i32>,
}

/// Crew row from joined queries.
#[derive(Debug)]
pub struct CrewRow {
    pub person_id: Uuid,
    pub person_name: String,
    pub department: String,
    pub job: String,
}

fn row_to_movie(r: sqlx::postgres::PgRow) -> MovieRow {
    let images_json: Value = r.get("images");
    let images: ImageMap = serde_json::from_value(images_json).unwrap_or_default();
    MovieRow {
        id: r.get("id"),
        title: r.get("title"),
        sort_title: r.get("sort_title"),
        year: r.get("year"),
        runtime: r.get("runtime"),
        rating: r.get("rating"),
        images,
        identifiers: r.get("identifiers"),
        is_in_library: r.get("is_in_library"),
        want_status: r.get("want_status"),
        release_date: r.get("release_date"),
        quality_profile_id: r.get("quality_profile_id"),
        preferred_languages: r.get("preferred_languages"),
        alternate_titles: r.get("alternate_titles"),
        media_root_id: r.get("media_root_id"),
        streamed_at: r.get("streamed_at"),
        created_at: r.get("created_at"),
        updated_at: r.get("updated_at"),
    }
}

// =============================================================================
// Create
// =============================================================================

/// Create a new movie.
pub async fn create<'e, E>(exec: E, input: MovieInput) -> Result<Uuid>
where
    E: Executor<'e, Database = Postgres>,
{
    let id = Uuid::now_v7();
    let identifiers = input.identifiers.unwrap_or_else(|| serde_json::json!({}));
    let is_released = input.is_released.unwrap_or(true);
    let images = serde_json::to_value(input.images.unwrap_or_default()).unwrap_or_default();
    let rating = input.rating.map(normalize_video_rating);

    let row = sqlx::query!(
        r#"
        INSERT INTO movies (id, title, sort_title, original_title, year, runtime,
                            description, tagline, images, identifiers,
                            genres, rating, rating_count, content_rating,
                            release_date, is_released, quality_profile_id,
                            preferred_languages, media_root_id, streamed_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
        RETURNING id
        "#,
        id,
        input.title,
        input.sort_title.as_deref(),
        input.original_title.as_deref(),
        input.year,
        input.runtime,
        input.description.as_deref(),
        input.tagline.as_deref(),
        &images,
        &identifiers,
        input.genres.as_deref(),
        rating,
        input.rating_count,
        input.content_rating.as_deref(),
        input.release_date,
        is_released,
        input.quality_profile_id,
        input.preferred_languages.as_deref(),
        input.media_root_id,
        input.streamed_at,
    )
    .fetch_one(exec)
    .await?;

    Ok(row.id)
}

// =============================================================================
// Read
// =============================================================================

/// Get a movie by ID (lightweight row).
pub async fn get<'e, E>(exec: E, id: Uuid) -> Result<Option<MovieRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let row = sqlx::query(
        r#"
        SELECT id, title, sort_title, year, runtime, rating, images, identifiers,
               EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id) AS is_in_library,
               want_status, release_date, quality_profile_id,
               preferred_languages, alternate_titles, media_root_id, streamed_at, created_at, updated_at
        FROM movies
        WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(exec)
    .await?;

    Ok(row.map(row_to_movie))
}

/// Get a movie with full details including cast and crew.
pub async fn get_with_details(pool: &sqlx::PgPool, id: Uuid) -> Result<Option<MovieDetail>> {
    let row = sqlx::query!(
        r#"
        SELECT id, title, sort_title, original_title, year, runtime,
               description, tagline, images, identifiers,
               genres, rating, rating_count, content_rating,
               kids_override, kids_allowed(kids_override, content_rating) AS "kids_allowed!",
               release_date, release_dates, is_released, quality_profile_id, preferred_languages,
               media_root_id, alternate_titles,
               EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id) AS "is_in_library!",
               want_status, streamed_at, created_at, updated_at
        FROM movies
        WHERE id = $1
        "#,
        id,
    )
    .fetch_optional(pool)
    .await?;

    let Some(r) = row else {
        return Ok(None);
    };

    let cast = get_cast(pool, id).await?;
    let crew = get_crew(pool, id).await?;

    let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();

    Ok(Some(MovieDetail {
        id: r.id,
        title: r.title,
        sort_title: r.sort_title,
        original_title: r.original_title,
        year: r.year,
        runtime: r.runtime,
        description: r.description,
        tagline: r.tagline,
        images,
        identifiers: r.identifiers.clone(),
        genres: r.genres,
        rating: r.rating,
        rating_count: r.rating_count,
        content_rating: r.content_rating,
        kids_override: r.kids_override,
        kids_allowed: r.kids_allowed,
        release_date: r.release_date,
        release_dates: serde_json::from_value(r.release_dates).unwrap_or_default(),
        is_released: r.is_released,
        quality_profile_id: r.quality_profile_id,
        preferred_languages: r.preferred_languages,
        media_root_id: r.media_root_id,
        alternate_titles: r.alternate_titles,
        is_in_library: r.is_in_library,
        want_status: r.want_status,
        streamed_at: r.streamed_at,
        created_at: r.created_at,
        updated_at: r.updated_at,
        cast,
        crew,
    }))
}

/// List movies with optional filters and cursor-based pagination.
fn push_list_filters(sql: &mut String, params: &mut Vec<String>, filters: &MovieListFilters) {
    if let Some(ref status) = filters.want_status {
        params.push(status.clone());
        sql.push_str(&format!(" AND want_status = ${}", params.len()));
    }

    if let Some(wanted) = filters.wanted {
        let negate = if wanted { "" } else { "NOT " };
        sql.push_str(&format!(
            " AND {negate}({})",
            super::active_want_sql("want_status")
        ));
    }

    if let Some(in_lib) = filters.is_in_library {
        let negate = if in_lib { "" } else { "NOT " };
        sql.push_str(&format!(
            " AND {negate}EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id)"
        ));
    }

    if let Some(ref q) = filters.search {
        let trimmed = q.trim();
        if !trimmed.is_empty() {
            params.push(format!("%{}%", trimmed));
            sql.push_str(&format!(" AND title ILIKE ${}", params.len()));
        }
    }

    super::push_genre_filter(sql, params, "movies", filters.genre.as_deref());

    if filters.kids_only {
        sql.push_str(&format!(" AND {}", crate::kids::allowed_sql("movies")));
    }
}

pub async fn list<'e, E>(exec: E, filters: &MovieListFilters) -> Result<Vec<MovieRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let sort = filters.sort.as_ref();

    let mut params: Vec<String> = Vec::new();
    let mut filter_sql = String::new();
    push_list_filters(&mut filter_sql, &mut params, filters);

    let usage_join = if sort.is_some_and(ListSort::needs_usage) {
        LibraryKind::Movie.usage_join(
            "movies.id",
            &format!("SELECT movies.id FROM movies WHERE TRUE{filter_sql}"),
            filters.watched_by,
        )
    } else {
        String::new()
    };
    let mut sql = format!(
        r#"
        SELECT id, title, sort_title, year, runtime, rating, images, identifiers,
               EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id) AS is_in_library,
               want_status, release_date, quality_profile_id,
               preferred_languages, alternate_titles, media_root_id, streamed_at, created_at, updated_at
        FROM movies{usage_join}
        WHERE TRUE{filter_sql}
        "#,
    );

    if sort.is_none()
        && let (Some(title), Some(id)) = (&filters.cursor_title, filters.cursor_id)
    {
        super::push_title_cursor(
            &mut sql,
            &mut params,
            (title, id),
            filters.direction,
            filters.cursor_inclusive,
        );
    }

    if let Some(sort) = sort {
        sql.push_str(" ORDER BY ");
        sql.push_str(&sort.order_by("movies"));
    } else {
        match filters.direction {
            PaginationDirection::Forward => {
                sql.push_str(" ORDER BY COALESCE(sort_title, title) ASC, id ASC");
            }
            PaginationDirection::Backward => {
                sql.push_str(" ORDER BY COALESCE(sort_title, title) DESC, id DESC");
            }
        }
    }

    let limit_idx = params.len() + 1;
    sql.push_str(&format!(" LIMIT ${} OFFSET {}", limit_idx, filters.offset));

    let mut q = sqlx::query(sqlx::AssertSqlSafe(sql.as_str()));
    for param in &params {
        q = q.bind(param);
    }
    q = q.bind(filters.limit);

    let rows = q.fetch_all(exec).await?;
    let mut result: Vec<MovieRow> = rows.into_iter().map(row_to_movie).collect();

    // Reverse backward results so they're in ascending order
    if filters.direction == PaginationDirection::Backward {
        result.reverse();
    }

    Ok(result)
}

/// Count movies matching filters, wherever the page starts.
pub async fn count<'e, E>(exec: E, filters: &MovieListFilters) -> Result<i64>
where
    E: Executor<'e, Database = Postgres>,
{
    count_where(exec, filters, None).await
}

/// How many of the filtered movies, in title order, come before the one at `(sort title, id)`.
pub async fn count_before<'e, E>(
    exec: E,
    filters: &MovieListFilters,
    position: (&str, Uuid),
) -> Result<i64>
where
    E: Executor<'e, Database = Postgres>,
{
    count_where(exec, filters, Some(position)).await
}

async fn count_where<'e, E>(
    exec: E,
    filters: &MovieListFilters,
    before: Option<(&str, Uuid)>,
) -> Result<i64>
where
    E: Executor<'e, Database = Postgres>,
{
    let mut sql = String::from("SELECT COUNT(*) FROM movies WHERE TRUE");
    let mut params: Vec<String> = Vec::new();
    push_list_filters(&mut sql, &mut params, filters);
    if let Some(position) = before {
        let direction = PaginationDirection::Backward;
        super::push_title_cursor(&mut sql, &mut params, position, direction, false);
    }

    let mut q = sqlx::query_scalar(sqlx::AssertSqlSafe(sql));
    for param in params {
        q = q.bind(param);
    }
    Ok(q.fetch_one(exec).await?)
}

// =============================================================================
// Update
// =============================================================================

/// Update a movie. Only non-None fields are updated.
/// Identifiers are replaced (not merged) if provided, preserving user edits.
pub async fn update<'e, E>(exec: E, id: Uuid, input: MovieUpdate) -> Result<bool>
where
    E: Executor<'e, Database = Postgres>,
{
    let images = serde_json::to_value(input.images.unwrap_or_default()).unwrap_or_default();
    let id_update = input.identifiers.is_some();
    let identifiers = input.identifiers.unwrap_or_default();
    let qp_update = input.quality_profile_id;
    let pl_update = input.preferred_languages;
    let mr_update = input.media_root_id;
    let rating = input.rating.map(normalize_video_rating);
    let release_dates = input
        .release_dates
        .map(|d| serde_json::to_value(d).unwrap_or_default());

    let result = sqlx::query!(
        r#"
        UPDATE movies SET
            title = COALESCE($2, title),
            sort_title = COALESCE($3, sort_title),
            original_title = COALESCE($4, original_title),
            year = COALESCE($5, year),
            runtime = COALESCE($6, runtime),
            description = COALESCE($7, description),
            tagline = COALESCE($8, tagline),
            images = images || $9,
            identifiers = CASE WHEN $10 THEN $11 ELSE identifiers END,
            genres = COALESCE($12, genres),
            rating = COALESCE($13, rating),
            rating_count = COALESCE($14, rating_count),
            content_rating = COALESCE($15, content_rating),
            release_date = COALESCE($16, release_date),
            is_released = COALESCE($17, is_released),
            quality_profile_id = CASE WHEN $18 THEN $19 ELSE quality_profile_id END,
            preferred_languages = CASE WHEN $26 THEN $20 ELSE preferred_languages END,
            media_root_id = CASE WHEN $21 THEN $22 ELSE media_root_id END,
            alternate_titles = COALESCE($23, alternate_titles),
            streamed_at = COALESCE($24, streamed_at),
            release_dates = COALESCE($25, release_dates),
            updated_at = NOW()
        WHERE id = $1
        "#,
        id,
        input.title.as_deref(),
        input.sort_title.as_deref(),
        input.original_title.as_deref(),
        input.year,
        input.runtime,
        input.description.as_deref(),
        input.tagline.as_deref(),
        &images,
        id_update,
        &identifiers,
        input.genres.as_deref(),
        rating,
        input.rating_count,
        input.content_rating.as_deref(),
        input.release_date,
        input.is_released,
        qp_update.is_some(),
        qp_update.flatten(),
        pl_update.as_ref().and_then(|l| l.as_deref()),
        mr_update.is_some(),
        mr_update.flatten(),
        input.alternate_titles.as_deref(),
        input.streamed_at,
        release_dates,
        pl_update.is_some(),
    )
    .execute(exec)
    .await?;

    Ok(result.rows_affected() > 0)
}

/// Delete a movie by ID.
pub async fn delete<'e, E>(exec: E, id: Uuid) -> Result<bool>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query!("DELETE FROM movies WHERE id = $1", id)
        .execute(exec)
        .await?;

    Ok(result.rows_affected() > 0)
}

/// Delete all movies belonging to a media root, returning each one's ID and want status.
pub async fn delete_by_media_root<'e, E>(
    exec: E,
    media_root_id: Uuid,
) -> Result<Vec<(Uuid, String)>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        "DELETE FROM movies WHERE media_root_id = $1 RETURNING id, want_status",
        media_root_id,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows.into_iter().map(|r| (r.id, r.want_status)).collect())
}

/// Delete orphaned movies: no *available* files, not wanted, no *available*
/// media root file pointing to them, not debrid-streamed, nothing a person did
/// with them (watched, a rating, a watchlist, an edit), and not recently updated
/// (grace period for in-progress jobs).
/// Returns IDs of deleted movies for search index cleanup.
pub async fn delete_orphaned_movies<'e, E>(exec: E) -> Result<Vec<Uuid>>
where
    E: Executor<'e, Database = Postgres>,
{
    let ids = sqlx::query_scalar!(
        r#"
        DELETE FROM movies
        WHERE want_status = 'none'
          AND streamed_at IS NULL
          AND updated_at < NOW() - INTERVAL '30 minutes'
          AND NOT EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id AND mf.available = true)
          AND NOT EXISTS (
              SELECT 1 FROM media_root_files mrf
              WHERE mrf.entity_id = movies.id AND mrf.entity_type = 'movie' AND mrf.available = true
          )
          AND user_edited_at IS NULL
          AND NOT EXISTS (
              SELECT 1 FROM watchlist_items w WHERE w.media_type = 'movie' AND w.media_id = movies.id
          )
          AND NOT EXISTS (
              SELECT 1 FROM movie_watch_states ws
              WHERE ws.movie_id = movies.id AND (ws.watched OR ws.rating IS NOT NULL)
          )
        RETURNING id
        "#,
    )
    .fetch_all(exec)
    .await?;

    Ok(ids)
}

// =============================================================================
// Status Operations
// =============================================================================

/// Set a movie's want_status.
pub async fn set_want_status<'e, E>(exec: E, id: Uuid, status: &str) -> Result<bool>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query!(
        "UPDATE movies SET want_status = $2, updated_at = NOW() WHERE id = $1",
        id,
        status,
    )
    .execute(exec)
    .await?;

    Ok(result.rows_affected() > 0)
}

pub struct WantSyncRow {
    pub id: Uuid,
    pub want_status: String,
    pub has_file: bool,
}

/// Every movie that is wanted, or that Kobload holds a pattern for.
pub async fn want_sync_rows<'e, E>(exec: E, pattern_ids: &[Uuid]) -> Result<Vec<WantSyncRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query_as!(
        WantSyncRow,
        r#"SELECT m.id, m.want_status,
                  EXISTS(SELECT 1 FROM movie_files f WHERE f.movie_id = m.id) AS "has_file!"
           FROM movies m
           WHERE m.want_status <> 'none' OR m.id = ANY($1)"#,
        pattern_ids,
    )
    .fetch_all(exec)
    .await?;
    Ok(rows)
}

/// Upsert a movie by a provider-specific identifier.
///
/// Tries atomic `ON CONFLICT` first; falls back to advisory-locked
/// SELECT + INSERT/UPDATE for providers without a unique index.
pub async fn upsert_by_provider(
    pool: &PgPool,
    provider_type: &str,
    provider_id: &str,
    input: MovieInput,
) -> Result<Uuid> {
    let id_key = format!("{provider_type}_id");
    let mut identifiers = input.identifiers.unwrap_or_else(|| serde_json::json!({}));
    if let Some(obj) = identifiers.as_object_mut() {
        obj.insert(id_key.clone(), Value::String(provider_id.to_string()));
    }
    let is_released = input.is_released.unwrap_or(true);
    let images = serde_json::to_value(input.images.unwrap_or_default()).unwrap_or_default();
    let rating = input.rating.map(normalize_video_rating);

    // Try atomic ON CONFLICT first
    let id = Uuid::now_v7();
    let upsert_sql = format!(
        r#"
        INSERT INTO movies (id, title, sort_title, original_title, year, runtime,
                            description, tagline, images, identifiers,
                            genres, rating, rating_count, content_rating,
                            release_date, is_released, quality_profile_id,
                            preferred_languages, media_root_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        ON CONFLICT ((identifiers->>'{id_key}'))
        DO UPDATE SET
            title = EXCLUDED.title,
            -- Existing value wins: it is either a hand-entered override or one the
            -- sort_title trigger derived, and the trigger re-derives it from the new
            -- title on this same UPDATE when it was not overridden.
            sort_title = COALESCE(movies.sort_title, EXCLUDED.sort_title),
            original_title = COALESCE(EXCLUDED.original_title, movies.original_title),
            year = COALESCE(EXCLUDED.year, movies.year),
            runtime = COALESCE(EXCLUDED.runtime, movies.runtime),
            description = COALESCE(EXCLUDED.description, movies.description),
            tagline = COALESCE(EXCLUDED.tagline, movies.tagline),
            images = movies.images || EXCLUDED.images,
            identifiers = movies.identifiers || EXCLUDED.identifiers,
            genres = COALESCE(EXCLUDED.genres, movies.genres),
            rating = COALESCE(EXCLUDED.rating, movies.rating),
            rating_count = COALESCE(EXCLUDED.rating_count, movies.rating_count),
            content_rating = COALESCE(EXCLUDED.content_rating, movies.content_rating),
            release_date = COALESCE(EXCLUDED.release_date, movies.release_date),
            is_released = EXCLUDED.is_released,
            quality_profile_id = COALESCE(EXCLUDED.quality_profile_id, movies.quality_profile_id),
            preferred_languages = COALESCE(EXCLUDED.preferred_languages, movies.preferred_languages),
            media_root_id = COALESCE(EXCLUDED.media_root_id, movies.media_root_id),
            updated_at = NOW()
        RETURNING id
        "#
    );

    let result = sqlx::query_as::<_, (Uuid,)>(sqlx::AssertSqlSafe(upsert_sql.as_str()))
        .bind(id)
        .bind(&input.title)
        .bind(input.sort_title.as_deref())
        .bind(input.original_title.as_deref())
        .bind(input.year)
        .bind(input.runtime)
        .bind(input.description.as_deref())
        .bind(input.tagline.as_deref())
        .bind(&images)
        .bind(&identifiers)
        .bind(input.genres.as_deref())
        .bind(rating)
        .bind(input.rating_count)
        .bind(input.content_rating.as_deref())
        .bind(input.release_date)
        .bind(is_released)
        .bind(input.quality_profile_id)
        .bind(input.preferred_languages.as_deref())
        .bind(input.media_root_id)
        .fetch_one(pool)
        .await;

    match result {
        Ok((row_id,)) => return Ok(row_id),
        Err(ref e) if super::is_no_unique_constraint_error(e) => {}
        Err(e) => return Err(e.into()),
    }

    // Fallback: advisory-locked SELECT + INSERT/UPDATE
    let lock_key = super::advisory_lock_key("movies", &id_key, provider_id);
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock($1)")
        .bind(lock_key)
        .execute(&mut *tx)
        .await?;

    let existing =
        super::resolve_provider_row(&mut tx, "movies", &id_key, provider_id, &identifiers).await?;

    let result_id = if let Some(existing_id) = existing {
        sqlx::query(
            r#"
            UPDATE movies SET
                title = $2,
                sort_title = COALESCE($3, sort_title),
                original_title = COALESCE($4, original_title),
                year = COALESCE($5, year),
                runtime = COALESCE($6, runtime),
                description = COALESCE($7, description),
                tagline = COALESCE($8, tagline),
                images = images || $9,
                identifiers = identifiers || $10,
                genres = COALESCE($11, genres),
                rating = COALESCE($12, rating),
                rating_count = COALESCE($13, rating_count),
                content_rating = COALESCE($14, content_rating),
                release_date = COALESCE($15, release_date),
                is_released = $16,
                quality_profile_id = COALESCE($17, quality_profile_id),
                preferred_languages = COALESCE($18, preferred_languages),
                media_root_id = COALESCE($19, media_root_id),
                updated_at = NOW()
            WHERE id = $1
            "#,
        )
        .bind(existing_id)
        .bind(&input.title)
        .bind(input.sort_title.as_deref())
        .bind(input.original_title.as_deref())
        .bind(input.year)
        .bind(input.runtime)
        .bind(input.description.as_deref())
        .bind(input.tagline.as_deref())
        .bind(&images)
        .bind(&identifiers)
        .bind(input.genres.as_deref())
        .bind(rating)
        .bind(input.rating_count)
        .bind(input.content_rating.as_deref())
        .bind(input.release_date)
        .bind(is_released)
        .bind(input.quality_profile_id)
        .bind(input.preferred_languages.as_deref())
        .bind(input.media_root_id)
        .execute(&mut *tx)
        .await?;
        existing_id
    } else {
        let new_id = Uuid::now_v7();
        sqlx::query(
            r#"
            INSERT INTO movies (id, title, sort_title, original_title, year, runtime,
                                description, tagline, images, identifiers,
                                genres, rating, rating_count, content_rating,
                                release_date, is_released, quality_profile_id,
                                preferred_languages, media_root_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
            "#,
        )
        .bind(new_id)
        .bind(&input.title)
        .bind(input.sort_title.as_deref())
        .bind(input.original_title.as_deref())
        .bind(input.year)
        .bind(input.runtime)
        .bind(input.description.as_deref())
        .bind(input.tagline.as_deref())
        .bind(&images)
        .bind(&identifiers)
        .bind(input.genres.as_deref())
        .bind(rating)
        .bind(input.rating_count)
        .bind(input.content_rating.as_deref())
        .bind(input.release_date)
        .bind(is_released)
        .bind(input.quality_profile_id)
        .bind(input.preferred_languages.as_deref())
        .bind(input.media_root_id)
        .execute(&mut *tx)
        .await?;
        new_id
    };

    tx.commit().await?;
    Ok(result_id)
}

// =============================================================================
// Cast & Crew
// =============================================================================

/// Get cast for a movie, joined with people.
async fn get_cast<'e, E>(exec: E, movie_id: Uuid) -> Result<Vec<CastRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        r#"
        SELECT mc.id, mc.person_id, p.name AS person_name,
               CASE WHEN p.images->'profile' IS NOT NULL
                    AND (p.images->'profile'->>'source_url' IS NOT NULL OR p.images->'profile'->>'cached_at' IS NOT NULL)
                    THEN '/api/v1/admin/people/' || p.id || '/image'
                    ELSE NULL
               END AS person_image_url,
               mc.character_name, mc.cast_order
        FROM movie_cast mc
        JOIN people p ON p.id = mc.person_id
        WHERE mc.movie_id = $1
        ORDER BY mc.cast_order ASC NULLS LAST
        "#,
        movie_id,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| CastRow {
            id: r.id,
            person_id: r.person_id,
            person_name: r.person_name,
            person_image_url: r.person_image_url,
            character_name: r.character_name,
            cast_order: r.cast_order,
        })
        .collect())
}

/// Get crew for a movie, joined with people.
async fn get_crew<'e, E>(exec: E, movie_id: Uuid) -> Result<Vec<CrewRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let rows = sqlx::query!(
        r#"
        SELECT mc.person_id, p.name AS person_name, mc.department, mc.job
        FROM movie_crew mc
        JOIN people p ON p.id = mc.person_id
        WHERE mc.movie_id = $1
        ORDER BY mc.department ASC, mc.job ASC
        "#,
        movie_id,
    )
    .fetch_all(exec)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| CrewRow {
            person_id: r.person_id,
            person_name: r.person_name,
            department: r.department,
            job: r.job,
        })
        .collect())
}

/// Replace all cast for a movie (delete existing, insert new).
pub async fn replace_cast(pool: &sqlx::PgPool, movie_id: Uuid, cast: Vec<CastInput>) -> Result<()> {
    let mut tx = pool.begin().await?;

    sqlx::query!("DELETE FROM movie_cast WHERE movie_id = $1", movie_id)
        .execute(&mut *tx)
        .await?;

    for c in cast {
        sqlx::query!(
            r#"
            INSERT INTO movie_cast (movie_id, person_id, character_name, cast_order)
            VALUES ($1, $2, $3, $4)
            "#,
            movie_id,
            c.person_id,
            c.character_name.as_deref(),
            c.cast_order,
        )
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}

/// Replace all crew for a movie (delete existing, insert new).
pub async fn replace_crew(pool: &sqlx::PgPool, movie_id: Uuid, crew: Vec<CrewInput>) -> Result<()> {
    let mut tx = pool.begin().await?;

    sqlx::query!("DELETE FROM movie_crew WHERE movie_id = $1", movie_id)
        .execute(&mut *tx)
        .await?;

    for c in crew {
        sqlx::query!(
            r#"
            INSERT INTO movie_crew (movie_id, person_id, department, job)
            VALUES ($1, $2, $3, $4)
            "#,
            movie_id,
            c.person_id,
            &c.department,
            &c.job,
        )
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}

// =============================================================================
// Lookup by identifier
// =============================================================================

// =============================================================================
// First By Letter (Alphabet Bar Jump Navigation)
// =============================================================================

/// Result from first_by_letter query - includes title for cursor creation.
#[derive(Debug)]
pub struct FirstByLetterResult {
    pub id: Uuid,
    pub title: String,
}

fn filter_where(filters: &MovieListFilters) -> (String, Vec<String>) {
    let mut sql = String::from("TRUE");
    let mut params = Vec::new();
    push_list_filters(&mut sql, &mut params, filters);
    (sql, params)
}

pub async fn facets(pool: &PgPool, filters: &MovieListFilters) -> Result<LibraryFacets> {
    let scope = |filters: MovieListFilters| {
        let (sql, params) = filter_where(&filters);
        Scope { sql, params }
    };
    let without_genre = scope(MovieListFilters {
        genre: None,
        ..filters.clone()
    });
    let without_status = scope(MovieListFilters {
        want_status: None,
        wanted: None,
        ..filters.clone()
    });
    Ok(library_facets::count(pool, "movies", "want_status", without_genre, without_status).await?)
}

/// The alphabet bar's jump target: the first title under `letter` (A-Z or `#`) in the list
/// `filters` narrows to, so the jump lands on a row that list holds. Paging fields are ignored.
pub async fn first_by_letter<'e, E>(
    exec: E,
    letter: &str,
    filters: &MovieListFilters,
) -> Result<Option<FirstByLetterResult>>
where
    E: Executor<'e, Database = Postgres>,
{
    let (where_clause, params) = filter_where(filters);
    let row =
        super::letters::first_by_letter(exec, "movies", &where_clause, params, letter).await?;
    Ok(row.map(|(id, title)| FirstByLetterResult { id, title }))
}

pub async fn available_letters<'e, E>(exec: E, filters: &MovieListFilters) -> Result<Vec<String>>
where
    E: Executor<'e, Database = Postgres>,
{
    let (where_clause, params) = filter_where(filters);
    Ok(super::letters::available_letters(exec, "movies", &where_clause, &params).await?)
}

// =============================================================================
// Lookup by identifier
// =============================================================================

/// Find a movie by a specific identifier key/value (e.g. "tmdb_id" = "12345").
pub async fn get_by_identifier<'e, E>(exec: E, key: &str, value: &str) -> Result<Option<MovieRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    let row = sqlx::query(
        r#"
        SELECT id, title, sort_title, year, runtime, rating, images, identifiers,
               EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id) AS is_in_library,
               want_status, release_date, quality_profile_id,
               preferred_languages, alternate_titles, media_root_id, streamed_at, created_at, updated_at
        FROM movies
        WHERE identifiers->>$1 = $2
        "#,
    )
    .bind(key)
    .bind(value)
    .fetch_optional(exec)
    .await?;

    Ok(row.map(row_to_movie))
}

// =============================================================================
// Rejected Releases
// =============================================================================

/// Append a rejected release entry to a movie's rejected_releases array.
pub async fn add_rejected_release<'e, E>(
    exec: E,
    id: Uuid,
    release_info: serde_json::Value,
) -> Result<bool>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query!(
        "UPDATE movies SET rejected_releases = rejected_releases || $2::jsonb, updated_at = NOW() WHERE id = $1",
        id,
        serde_json::json!([release_info]),
    )
    .execute(exec)
    .await?;

    Ok(result.rows_affected() > 0)
}

/// Clear all rejected releases for a movie.
pub async fn clear_rejected_releases<'e, E>(exec: E, id: Uuid) -> Result<bool>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query!(
        "UPDATE movies SET rejected_releases = '[]'::jsonb, updated_at = NOW() WHERE id = $1",
        id,
    )
    .execute(exec)
    .await?;

    Ok(result.rows_affected() > 0)
}

/// Get rejected releases for a movie.
pub async fn get_rejected_releases<'e, E>(exec: E, id: Uuid) -> Result<serde_json::Value>
where
    E: Executor<'e, Database = Postgres>,
{
    let row = sqlx::query_scalar!("SELECT rejected_releases FROM movies WHERE id = $1", id,)
        .fetch_optional(exec)
        .await?;

    Ok(row.unwrap_or(serde_json::json!([])))
}

/// Never touched by enrichment or a metadata refresh: this is the admin's decision.
pub async fn set_kids_override<'e, E>(
    exec: E,
    id: Uuid,
    kids_override: Option<bool>,
) -> Result<bool>
where
    E: Executor<'e, Database = Postgres>,
{
    let result = sqlx::query!(
        "UPDATE movies SET kids_override = $1 WHERE id = $2",
        kids_override,
        id
    )
    .execute(exec)
    .await?;
    Ok(result.rows_affected() > 0)
}

/// Every genre on the browse page, alphabetical, with how many titles carry it and a random
/// one of those titles that has a backdrop.
pub async fn genre_counts<'e, E>(
    exec: E,
    kids_only: bool,
) -> Result<Vec<(String, i64, Option<Uuid>)>>
where
    E: Executor<'e, Database = Postgres>,
{
    let kids_condition = if kids_only {
        format!(" AND {}", crate::kids::allowed_sql("movies"))
    } else {
        String::new()
    };
    let has_backdrop = crate::images::has_image_sql("movies", "backdrop");
    let sql = format!(
        "SELECT g AS name, COUNT(*) AS count,
                (array_agg(movies.id ORDER BY random()) FILTER (WHERE {has_backdrop}))[1] AS backdrop_id
         FROM movies, unnest(movies.genres) g
         WHERE EXISTS (SELECT 1 FROM movie_files mf WHERE mf.movie_id = movies.id){kids_condition}
         GROUP BY g
         ORDER BY lower(g)"
    );
    Ok(
        sqlx::query_as::<_, (String, i64, Option<Uuid>)>(sqlx::AssertSqlSafe(sql))
            .fetch_all(exec)
            .await?,
    )
}

//! The library list of TV shows and of sports leagues, which are shows of another category:
//! its filters, orders and paging, its alphabet bar and its facets.

use axum::Json;
use axum::extract::{Query, State};
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::library::helpers::{NameCursor, encode_name_cursor, paginated_window};
use crate::library::list_page::ListPage;
use crate::library::types::PaginatedResponse;
use crate::tv::AppError;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::images::endpoint_url;
use kobbler_db::repositories::list_sort::ListSort;
use kobbler_db::repositories::storage_usage::{LibraryKind, StorageUsage};
use kobbler_db::repositories::{PaginationDirection, storage_usage, tv_shows, tv_watch_states};

/// Which shows a route lists, by their `content_category`.
pub trait Category: Send + 'static {
    const NAME: &'static str;
}

pub struct Tv;
impl Category for Tv {
    const NAME: &'static str = "tv";
}

pub struct Sport;
impl Category for Sport {
    const NAME: &'static str = "sport";
}

/// What narrows the show list, its alphabet bar and its facets alike.
#[derive(Debug, Deserialize)]
pub struct ShowFilterQuery {
    /// Set to pick up new episodes by itself, as opposed to `wanted`: an episode asked for.
    pub wanting: Option<bool>,
    pub wanted: Option<bool>,
    pub is_in_library: Option<bool>,
    /// One status or several, comma separated.
    pub status: Option<String>,
    pub search: Option<String>,
    pub genre: Option<String>,
}

impl ShowFilterQuery {
    fn for_viewer<C: Category>(self, auth: &AuthUser) -> tv_shows::TvShowListFilters {
        tv_shows::TvShowListFilters {
            content_category: Some(C::NAME.to_string()),
            wanting: self.wanting,
            wanted: self.wanted,
            is_in_library: self.is_in_library,
            status: self.status,
            search: self.search,
            genre: self.genre,
            kids_only: auth.is_kids,
            ..Default::default()
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct ListShowsQuery {
    pub limit: Option<i64>,
    pub cursor: Option<String>,
    pub direction: Option<String>,
    pub around: Option<String>,
    pub around_before: Option<i64>,
    pub sort: Option<String>,
}

#[derive(Debug, Serialize)]
struct ShowListResponse {
    id: Uuid,
    title: String,
    sort_title: Option<String>,
    year: Option<i32>,
    poster_url: Option<String>,
    backdrop_url: Option<String>,
    logo_url: Option<String>,
    identifiers: serde_json::Value,
    status: Option<String>,
    network: Option<String>,
    auto_want_mode: String,
    content_category: String,
    #[serde(with = "time::serde::rfc3339::option")]
    streamed_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
    aired_episode_count: i64,
    in_library_count: i64,
    /// Episodes being chased, specials included
    wanted_count: i64,
    rating: Option<f64>,
    watched: bool,
    #[serde(flatten)]
    storage: StorageUsage,
}

/// GET /api/v1/admin/tv/shows and /api/v1/admin/sports/leagues
pub async fn list<C: Category>(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<ListShowsQuery>,
    Query(narrowed_to): Query<ShowFilterQuery>,
) -> Result<impl IntoResponse, AppError> {
    let narrowed_to = narrowed_to.for_viewer::<C>(&auth);
    let limit = params.limit.unwrap_or(50).min(200);

    // Handle "around" mode
    if let Some(ref around_id_str) = params.around {
        let around_id: Uuid = around_id_str
            .parse()
            .map_err(|_| AppError::BadRequest("Invalid around ID".into()))?;
        let before_count = params.around_before.unwrap_or(0).max(0);
        let after_limit = limit - before_count;

        let target = tv_shows::get(&state.pool, around_id)
            .await
            .map_err(|e| AppError::Internal(format!("Failed to get show: {e}")))?
            .ok_or_else(|| AppError::NotFound("Show not found".into()))?;

        let target_sort = target
            .sort_title
            .as_deref()
            .unwrap_or(&target.title)
            .to_string();

        // One row past `before_count` doubles as the "is anything before this window"
        // probe, so around_before=0 still costs a single LIMIT 1 index lookup.
        let before_filters = tv_shows::TvShowListFilters {
            limit: before_count + 1,
            cursor_title: Some(target_sort.clone()),
            cursor_id: Some(around_id),
            direction: PaginationDirection::Backward,
            ..narrowed_to.clone()
        };
        let mut before_rows = tv_shows::list(&state.pool, &before_filters)
            .await
            .map_err(|e| AppError::Internal(format!("Failed to list shows: {e}")))?;

        let has_previous = before_rows.len() as i64 > before_count;
        let overshoot = before_rows.len().saturating_sub(before_count as usize);
        before_rows.drain(..overshoot);
        let shown_before = before_rows.len() as i64;

        // Forward window resumes after the last before-item; with no before-items it
        // starts *at* the target, so the cursor has to be inclusive.
        let (cursor_title, cursor_id, cursor_inclusive) = match before_rows.last() {
            Some(last_before) => (
                last_before
                    .sort_title
                    .as_deref()
                    .unwrap_or(&last_before.title)
                    .to_string(),
                last_before.id,
                false,
            ),
            None => (target_sort.clone(), around_id, true),
        };

        let after_filters = tv_shows::TvShowListFilters {
            limit: after_limit + 1,
            cursor_title: Some(cursor_title),
            cursor_id: Some(cursor_id),
            direction: PaginationDirection::Forward,
            cursor_inclusive,
            ..narrowed_to.clone()
        };

        let after_rows = tv_shows::list(&state.pool, &after_filters)
            .await
            .map_err(|e| AppError::Internal(format!("Failed to list shows: {e}")))?;

        let has_more = after_rows.len() as i64 > after_limit;
        let after_items: Vec<_> = after_rows.into_iter().take(after_limit as usize).collect();

        let mut combined = before_rows;
        combined.extend(after_items);

        let prev_cursor = if has_previous {
            combined.first().map(|first| {
                let sort = first.sort_title.as_deref().unwrap_or(&first.title);
                encode_name_cursor(&NameCursor {
                    id: first.id,
                    name: sort.to_string(),
                })
            })
        } else {
            None
        };

        let next_cursor = if has_more {
            combined.last().map(|last| {
                let sort = last.sort_title.as_deref().unwrap_or(&last.title);
                encode_name_cursor(&NameCursor {
                    id: last.id,
                    name: sort.to_string(),
                })
            })
        } else {
            None
        };

        let items = to_show_list_responses(&state, &auth, combined).await?;
        let (total, before_target) = tokio::try_join!(
            tv_shows::count(&state.pool, &narrowed_to),
            tv_shows::count_before(&state.pool, &narrowed_to, (&target_sort, around_id)),
        )
        .map_err(|e| AppError::Internal(format!("Failed to count shows: {e}")))?;
        return Ok(Json(PaginatedResponse {
            items,
            next_cursor,
            prev_cursor,
            total_count: Some(total),
            offset: Some(before_target - shown_before),
        }));
    }

    let sort = ListSort::parse(LibraryKind::Show, params.sort.as_deref())
        .map_err(|e| AppError::BadRequest(e.to_string()))?;
    let page = ListPage::parse(
        sort.is_none(),
        params.cursor.as_deref(),
        params.direction.as_deref(),
    );

    let filters = tv_shows::TvShowListFilters {
        limit: limit + 1,
        cursor_title: page.cursor_title.clone(),
        cursor_id: page.cursor_id,
        direction: page.direction,
        offset: page.offset,
        watched_by: auth.watching_visible(),
        cursor_inclusive: false,
        sort,
        ..narrowed_to
    };

    let total_count = if page.is_first() {
        Some(
            tv_shows::count(&state.pool, &filters)
                .await
                .map_err(|e| AppError::Internal(format!("Failed to count shows: {e}")))?,
        )
    } else {
        None
    };

    let rows = tv_shows::list(&state.pool, &filters)
        .await
        .map_err(|e| AppError::Internal(format!("Failed to list shows: {e}")))?;

    let (items, has_previous, has_next) =
        paginated_window(rows, limit, page.direction, page.is_first());

    let (next_cursor, prev_cursor) =
        page.cursors(&items, has_previous, has_next, |row| NameCursor {
            id: row.id,
            name: row.sort_title.as_deref().unwrap_or(&row.title).to_string(),
        });

    let response_items = to_show_list_responses(&state, &auth, items).await?;

    Ok(Json(PaginatedResponse {
        items: response_items,
        next_cursor,
        prev_cursor,
        total_count,
        offset: None,
    }))
}

async fn to_show_list_responses(
    state: &AppState,
    auth: &AuthUser,
    rows: Vec<tv_shows::TvShowRow>,
) -> Result<Vec<ShowListResponse>, AppError> {
    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let watched = tv_watch_states::fully_watched_shows(&state.pool, &ids, auth.user_id)
        .await
        .map_err(|e| AppError::Internal(format!("Failed to load watch states: {e}")))?;
    let usage = storage_usage::for_titles(
        &state.pool,
        LibraryKind::Show,
        &ids,
        auth.watching_visible(),
    )
    .await
    .map_err(|e| AppError::Internal(format!("Failed to load storage usage: {e}")))?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let poster_url = endpoint_url(
                &r.images,
                "poster",
                "/api/v1/admin/tv/shows/",
                r.id,
                "/poster",
            );
            let backdrop_url = endpoint_url(
                &r.images,
                "backdrop",
                "/api/v1/admin/tv/shows/",
                r.id,
                "/backdrop",
            );
            let logo_url =
                endpoint_url(&r.images, "logo", "/api/v1/admin/tv/shows/", r.id, "/logo");
            ShowListResponse {
                watched: watched.contains(&r.id),
                id: r.id,
                title: r.title,
                sort_title: r.sort_title,
                year: r.year,
                poster_url,
                backdrop_url,
                logo_url,
                identifiers: r.identifiers,
                status: r.status,
                network: r.network,
                auto_want_mode: r.auto_want_mode,
                content_category: r.content_category,
                streamed_at: r.streamed_at,
                created_at: r.created_at,
                updated_at: r.updated_at,
                aired_episode_count: r.aired_episode_count,
                in_library_count: r.in_library_count,
                wanted_count: r.wanted_count,
                rating: r.rating,
                storage: usage.get(&r.id).copied().unwrap_or_default(),
            }
        })
        .collect())
}

#[derive(Debug, Deserialize)]
pub struct FirstByLetterQuery {
    pub letter: String,
}

#[derive(Debug, Serialize)]
struct FirstByLetterResponse {
    id: Uuid,
    title: String,
}

/// GET …/first-by-letter?letter=A
pub async fn first_by_letter<C: Category>(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<FirstByLetterQuery>,
    Query(narrowed_to): Query<ShowFilterQuery>,
) -> Result<impl IntoResponse, AppError> {
    let letter = params.letter.trim().to_uppercase();
    if letter.is_empty() {
        return Err(AppError::BadRequest("letter parameter required".into()));
    }
    if letter != "#" && (letter.len() != 1 || !letter.chars().next().unwrap().is_ascii_alphabetic())
    {
        return Err(AppError::BadRequest("letter must be A-Z or #".into()));
    }

    let filters = narrowed_to.for_viewer::<C>(&auth);
    match tv_shows::first_by_letter(&state.pool, &letter, &filters).await {
        Ok(Some(result)) => Ok(Json(FirstByLetterResponse {
            id: result.id,
            title: result.title,
        })
        .into_response()),
        Ok(None) => Err(AppError::NotFound("no shows found for letter".into())),
        Err(e) => Err(AppError::Internal(format!(
            "Failed to find show by letter: {e}"
        ))),
    }
}

#[derive(Debug, Serialize)]
struct AvailableLettersResponse {
    letters: Vec<String>,
}

/// GET …/available-letters
pub async fn available_letters<C: Category>(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(narrowed_to): Query<ShowFilterQuery>,
) -> Result<impl IntoResponse, AppError> {
    let letters = tv_shows::available_letters(&state.pool, &narrowed_to.for_viewer::<C>(&auth))
        .await
        .map_err(|e| AppError::Internal(format!("Failed to get available letters: {e}")))?;
    Ok(Json(AvailableLettersResponse { letters }))
}

/// GET …/facets
/// Contextual genre + show-status counts for drill-down filtering.
pub async fn facets<C: Category>(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(narrowed_to): Query<ShowFilterQuery>,
) -> Result<impl IntoResponse, AppError> {
    tv_shows::facets(&state.pool, &narrowed_to.for_viewer::<C>(&auth))
        .await
        .map(Json)
        .map_err(|e| AppError::Internal(format!("Failed to get TV facets: {e}")))
}

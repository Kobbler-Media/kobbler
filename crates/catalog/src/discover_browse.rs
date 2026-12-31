//! The Discover page: every row of Home, and what is still to come, under one set of filters.

use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use futures::StreamExt;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_metadata::video_metadata::tmdb::title_lists::TitleList;
use kobbler_search::discover_items::{attach_status, leave_out_owned};
use kobbler_search::for_you::{ForYouItem, for_you};
use kobbler_search::home_rows::{self, SeeAll};
use kobbler_search::list_params::ListParams;
use kobbler_search::title_filter::TitleFilterParams;
use kobbler_search::title_lists::Cursor;
use serde_json::json;
use sqlx::PgPool;
use tracing::warn;

use crate::discover::DiscoverSectionWithStatus;
use crate::discover_lists::{PageQuery, not_for_kids, read, refuse, tmdb};

const SHOWN_PER_ROW: usize = 20;
/// Each row is a film list and a show list to read.
const ROWS_AT_ONCE: usize = 4;

/// GET /api/v1/admin/discover/browse
pub async fn browse(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(mut params): Query<ListParams>,
    Query(page): Query<PageQuery>,
) -> Response {
    if auth.is_kids {
        return not_for_kids();
    }
    let pool = &state.pool;
    let config = state.runtime_config.get().await;
    // Each row keeps its own order.
    params.sort = None;
    if let Err(message) = params.filter(TitleList::Popular, String::new(), auth.sections) {
        return refuse(StatusCode::BAD_REQUEST, message);
    }
    let tmdb = match tmdb(&state).await {
        Ok(tmdb) => tmdb,
        Err(refused) => return refused,
    };
    let rows = match home_rows::browse_layout(pool, &config.discover_streaming_services).await {
        Ok(rows) => rows,
        Err(e) => {
            return refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("Failed to read the rows: {e}"),
            );
        }
    };
    let hide_owned = page.hides_owned(config.discover_hide_owned);

    let narrowed = rows.into_iter().filter_map(|row| {
        let list = row.see_all.title_list();
        let params = row.see_all.params.within(&params)?;
        let filter = params
            .filter(list, config.discover_region.clone(), auth.sections)
            .ok()?;
        let see_all = SeeAll {
            list: row.see_all.list,
            params,
        };
        Some((row.id, row.title, see_all, filter))
    });
    let tmdb = &tmdb;
    let read_rows = futures::stream::iter(narrowed)
        .map(async |(id, title, see_all, filter)| {
            let found = read(
                pool,
                tmdb,
                &filter,
                Cursor::START,
                SHOWN_PER_ROW,
                hide_owned,
            )
            .await;
            (id, title, see_all, found)
        })
        .buffered(ROWS_AT_ONCE)
        .collect::<Vec<_>>();
    let (read_rows, for_you) = tokio::join!(
        read_rows,
        narrowed_for_you(pool, &auth, &params, hide_owned)
    );

    let mut sections = Vec::new();
    let mut failed = None;
    for (i, (section_key, title, see_all, found)) in read_rows.into_iter().enumerate() {
        match found {
            Ok(found) if found.items.is_empty() => {}
            Ok(found) => sections.push(DiscoverSectionWithStatus {
                title,
                section_key,
                sort_order: i as i32,
                see_all: Some(see_all),
                items: attach_status(pool, found.items).await,
            }),
            Err(e) => {
                warn!("Discover row {section_key} left out: {e}");
                failed = Some(e);
            }
        }
    }
    if let Some(e) = failed.filter(|_| sections.is_empty()) {
        return refuse(StatusCode::BAD_GATEWAY, format!("TMDB error: {e}"));
    }
    Json(json!({ "rows": sections, "for_you": for_you })).into_response()
}

/// The picks that fit. They know their kind, genre and score only, so any other filter leaves
/// all of them out.
async fn narrowed_for_you(
    pool: &PgPool,
    auth: &AuthUser,
    params: &ListParams,
    hide_owned: bool,
) -> Vec<ForYouItem> {
    let known = ListParams {
        title_type: params.title_type.clone(),
        genre: params.genre.clone(),
        min_score: params.min_score.clone(),
        ..Default::default()
    };
    let titles = TitleFilterParams {
        genre: params.genre.clone(),
        min_score: params.min_score.as_ref().and_then(|s| s.parse().ok()),
        ..Default::default()
    };
    let Ok(titles) = titles.filter() else {
        return vec![];
    };
    if known != *params {
        return vec![];
    }
    let mut picks = for_you(pool, auth.user_id, auth.is_kids, auth.sections).await;
    picks.retain(|pick| {
        let item = &pick.item.item;
        params
            .title_type
            .as_ref()
            .is_none_or(|t| t.is_empty() || *t == item.media_type)
            && titles
                .as_ref()
                .is_none_or(|t| t.holds(&item.genres, item.rating, item.year))
    });
    if hide_owned {
        let mut left: Vec<_> = picks.iter().map(|p| p.item.item.clone()).collect();
        leave_out_owned(pool, &mut left).await;
        picks.retain(|p| {
            let item = &p.item.item;
            left.iter()
                .any(|l| l.media_type == item.media_type && l.provider_id == item.provider_id)
        });
    }
    picks
}

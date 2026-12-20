//! GET /api/v1/admin/wanted/items: books, movies and TV seasons still wanted, in one list.

use axum::Json;
use axum::extract::{Query, State};
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::movies::AppError;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::images::{ImageMap, endpoint_url};
use kobbler_db::repositories::{ACTIVE_WANT_STATUSES, books, wanted_list};

#[derive(Debug, Serialize)]
pub struct WantedEntry {
    pub kind: &'static str,
    pub id: Uuid,
    pub title: String,
    pub art_url: Option<String>,
    pub want_status: String,
    /// The library already holds it, so the want is for a better copy.
    pub has_file: bool,
    #[serde(with = "time::serde::rfc3339")]
    pub updated_at: OffsetDateTime,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub series: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub show_id: Option<Uuid>,
    /// `tv` or `sport`: a league's season is a TV season of events.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content_category: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub season_title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub season_identifier: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_special: Option<bool>,
    /// Wanted episodes in the season.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub episodes: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub season_episodes: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct WantedItemsQuery {
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct WantedItemsResponse {
    pub items: Vec<WantedEntry>,
    pub total: usize,
}

const MAX_ITEMS: usize = 1000;

/// Furthest along first: a season reads as downloading while any episode is.
const PROGRESS: [&str; 6] = [
    "ingesting",
    "downloading",
    "searching",
    "watching",
    "wanted",
    "search_failed",
];

fn season_status(statuses: &[String]) -> String {
    PROGRESS
        .iter()
        .find(|s| statuses.iter().any(|x| x == *s))
        .map(|s| s.to_string())
        .or_else(|| statuses.first().cloned())
        .unwrap_or_default()
}

fn db(e: impl std::fmt::Display) -> AppError {
    AppError::Internal(format!("Failed to list wanted: {e}"))
}

fn image_map(images: Value) -> ImageMap {
    serde_json::from_value(images).unwrap_or_default()
}

fn entry(
    kind: &'static str,
    id: Uuid,
    title: String,
    want_status: String,
    updated_at: OffsetDateTime,
) -> WantedEntry {
    WantedEntry {
        kind,
        id,
        title,
        art_url: None,
        want_status,
        has_file: false,
        updated_at,
        year: None,
        author: None,
        series: None,
        show_id: None,
        content_category: None,
        season_title: None,
        season_identifier: None,
        is_special: None,
        episodes: None,
        season_episodes: None,
    }
}

pub async fn list_wanted_items(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(page): Query<WantedItemsQuery>,
) -> Result<impl IntoResponse, AppError> {
    auth.require_contributor()
        .map_err(|_| AppError::Forbidden)?;
    let (book_rows, movie_rows, season_rows) = tokio::try_join!(
        async {
            books::list_wanted(&state.pool, None, None)
                .await
                .map_err(db)
        },
        async {
            wanted_list::movies(&state.pool, &ACTIVE_WANT_STATUSES)
                .await
                .map_err(db)
        },
        async {
            wanted_list::seasons(&state.pool, &ACTIVE_WANT_STATUSES)
                .await
                .map_err(db)
        },
    )?;

    let mut items = Vec::with_capacity(book_rows.len() + movie_rows.len() + season_rows.len());
    items.extend(book_rows.into_iter().map(|b| WantedEntry {
        art_url: endpoint_url(&b.images, "cover", "/api/v1/library/books/", b.id, "/cover"),
        author: b.author,
        series: b.series_name,
        ..entry("book", b.id, b.title, b.want_status, b.updated_at)
    }));
    items.extend(movie_rows.into_iter().map(|m| WantedEntry {
        art_url: endpoint_url(
            &image_map(m.images),
            "poster",
            "/api/v1/admin/movies/",
            m.id,
            "/poster",
        ),
        has_file: m.has_file,
        year: m.year,
        ..entry("movie", m.id, m.title, m.want_status, m.updated_at)
    }));
    items.extend(season_rows.into_iter().map(|s| {
        WantedEntry {
            art_url: endpoint_url(
                &image_map(s.season_images),
                "poster",
                "/api/v1/admin/tv/seasons/",
                s.id,
                "/poster",
            )
            .or_else(|| {
                endpoint_url(
                    &image_map(s.show_images),
                    "poster",
                    "/api/v1/admin/tv/shows/",
                    s.show_id,
                    "/poster",
                )
            }),
            has_file: s.episodes_with_file == s.episodes,
            show_id: Some(s.show_id),
            content_category: Some(s.content_category),
            season_title: s.season_title,
            season_identifier: Some(s.season_identifier),
            is_special: Some(s.is_special),
            episodes: Some(s.episodes),
            season_episodes: Some(s.season_episodes),
            ..entry(
                "tv_season",
                s.id,
                s.show_title,
                season_status(&s.statuses),
                s.updated_at,
            )
        }
    }));
    items.sort_by_key(|i| (std::cmp::Reverse(i.updated_at), i.id));
    let total = items.len();
    let items = items
        .into_iter()
        .skip(page.offset.unwrap_or(0))
        .take(page.limit.unwrap_or(MAX_ITEMS).min(MAX_ITEMS))
        .collect();

    Ok(Json(WantedItemsResponse { items, total }))
}

#[cfg(test)]
mod tests {
    use super::season_status;

    #[test]
    fn a_season_reads_as_its_furthest_episode() {
        let cases: [(&[&str], &str); 4] = [
            (&["wanted", "downloading"], "downloading"),
            (&["search_failed", "wanted"], "wanted"),
            (&["search_failed"], "search_failed"),
            (&["ingesting", "searching"], "ingesting"),
        ];
        for (statuses, want) in cases {
            let statuses: Vec<String> = statuses.iter().map(|s| s.to_string()).collect();
            assert_eq!(season_status(&statuses), want, "{statuses:?}");
        }
    }
}

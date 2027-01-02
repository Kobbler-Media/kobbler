use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_search::search::UnifiedSearchRequest;
use kobbler_search::title_filter::TitleFilterParams;
use kobbler_search::wall;

use super::search::visible_hits;

/// Each kind on the wall, and the catalogue that knows more of it.
const KINDS: [(&str, Option<&str>); 8] = [
    ("movie", Some("movie")),
    ("tv_show", Some("tv")),
    ("book", Some("book")),
    ("author", None),
    ("series", None),
    ("person", None),
    ("tv_season", None),
    ("tv_episode", None),
];

#[derive(Debug, Deserialize)]
pub struct WallQuery {
    pub q: String,
    /// Comma separated kinds to narrow it to, such as `movie,tv_show`.
    #[serde(default)]
    pub types: String,
    /// Library hits, and titles from elsewhere, of each kind.
    #[serde(default = "default_limit")]
    pub limit: usize,
}

fn default_limit() -> usize {
    40
}

/// The library and the titles known from TMDB and Hardcover in one ranked list, without asking
/// either of them. `genre`, `min_score`, `year_from` and `year_to` narrow it to the library's
/// films and shows they hold for. Kids see the library alone.
/// GET /api/v1/admin/search/wall?q=...&types=movie,tv_show&limit=40
pub async fn search_wall(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<WallQuery>,
    Query(titles): Query<TitleFilterParams>,
) -> Response {
    let refuse = |message: &str| {
        (StatusCode::BAD_REQUEST, Json(json!({ "error": message }))).into_response()
    };
    if query.q.trim().is_empty() {
        return refuse("Search query cannot be empty");
    }
    let titles = match titles.filter() {
        Ok(titles) => titles,
        Err(message) => return refuse(&message),
    };
    let asked: Vec<&str> = query
        .types
        .split(',')
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .collect();
    let chosen: Vec<_> = KINDS
        .iter()
        .filter(|(kind, _)| asked.is_empty() || asked.contains(kind))
        .collect();
    if chosen.is_empty() {
        return refuse("No such type");
    }
    let kinds: Vec<String> = chosen.iter().map(|(kind, _)| kind.to_string()).collect();
    let catalogues: Vec<String> = chosen
        .iter()
        .filter_map(|(_, media)| *media)
        .filter(|media| !auth.is_kids && titles.is_none() && auth.sections.has_title(media))
        .map(str::to_string)
        .collect();
    let limit = query.limit.clamp(1, 200);

    let hits = async {
        let config = state.runtime_config.get().await;
        let semantic = kobbler_search::search::semantic::query_vector(&config, &query.q).await;
        visible_hits(
            &state,
            &auth,
            UnifiedSearchRequest {
                query: &query.q,
                limit,
                offset: 0,
                kinds: &kinds,
                semantic: semantic.as_ref(),
                sections: auth.sections,
                titles: titles.as_ref(),
                posters: true,
            },
        )
        .await
    };
    let (hits, catalogue) = tokio::join!(
        hits,
        wall::catalogue(
            &state.pool,
            state.search.as_ref(),
            &query.q,
            &catalogues,
            limit
        )
    );
    let hits = match hits {
        Ok(hits) => hits,
        Err(message) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": message })),
            )
                .into_response();
        }
    };
    let catalogue = catalogue.unwrap_or_else(|e| {
        tracing::warn!(error = %e, "Known titles could not be searched");
        Vec::new()
    });
    Json(json!({ "items": wall::arrange(&query.q, hits, catalogue) })).into_response()
}

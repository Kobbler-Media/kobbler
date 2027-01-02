//! Search-related endpoints for the admin API.

use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use meilisearch_sdk::client::Client;
use serde::{Deserialize, Serialize};

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::sections::SectionSet;
use kobbler_db::repositories::search_suggestions;
use kobbler_search::search::{UnifiedSearchRequest, UnifiedSearchResponse, sections};
use kobbler_search::settings_catalog;
use kobbler_search::static_pages::{SearchReindexPayload, get_static_commands, get_static_pages};
use kobbler_search::title_filter::TitleFilterParams;

#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    /// Search query string
    pub q: String,
    /// Max results per type (default: 5)
    #[serde(default = "default_limit")]
    pub limit: usize,
    /// Comma separated hit types to narrow the search to, such as `movie,tv_show`
    #[serde(default)]
    pub types: String,
    /// Hits of each type to skip. Only with `types`
    #[serde(default)]
    pub offset: usize,
}

fn default_limit() -> usize {
    5
}

/// Unified search across all entity types with relevance ranking.
/// GET /api/v1/admin/search?q=...&limit=5&types=movie,tv_show&offset=0
///
/// `top_hits` contains the best hit of each type (ordered by relevance).
/// `remaining` contains all other results in relevance order. Every type is sure of `limit`
/// places; without `types`, places the others leave are filled by relevance. `genre`,
/// `min_score`, `year_from` and `year_to` narrow it to films and shows they hold for.
pub async fn search(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<SearchQuery>,
    Query(titles): Query<TitleFilterParams>,
) -> impl IntoResponse {
    if query.q.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "Search query cannot be empty" })),
        )
            .into_response();
    }

    let kinds: Vec<String> = query
        .types
        .split(',')
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_string)
        .collect();
    if query.offset > 0 && kinds.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "offset needs types" })),
        )
            .into_response();
    }

    let titles = match titles.filter() {
        Ok(titles) => titles,
        Err(message) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({ "error": message })),
            )
                .into_response();
        }
    };

    let config = state.runtime_config.get().await;
    let semantic = kobbler_search::search::semantic::query_vector(&config, &query.q).await;
    let request = UnifiedSearchRequest {
        query: &query.q,
        limit: query.limit.clamp(1, 200),
        offset: query.offset,
        kinds: &kinds,
        semantic: semantic.as_ref(),
        sections: auth.sections,
        titles: titles.as_ref(),
        posters: kinds.is_empty(),
    };
    match visible_hits(&state, &auth, request).await {
        Ok(result) => Json(result).into_response(),
        Err(message) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "error": message })),
        )
            .into_response(),
    }
}

/// What the library's search finds of what this person may see.
pub(super) async fn visible_hits(
    state: &AppState,
    auth: &AuthUser,
    request: UnifiedSearchRequest<'_>,
) -> Result<UnifiedSearchResponse, &'static str> {
    let mut result = state.search.unified_search(request).await.map_err(|e| {
        tracing::error!(error = %e, "Search query failed");
        "Search failed"
    })?;
    if auth.is_kids {
        kobbler_search::search::kids::filter_search(&state.pool, &mut result)
            .await
            .map_err(|e| {
                tracing::error!(error = %e, "Kids search filter failed");
                "Search failed"
            })?;
    }
    let on = SectionSet::ALL.without(state.runtime_config.disabled_sections().await);
    sections::filter_search(&state.pool, auth.sections, on, &mut result)
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "Section search filter failed");
            "Search failed"
        })?;
    Ok(result)
}

#[derive(Debug, Deserialize)]
pub struct SettingsSearchQuery {
    pub q: String,
    #[serde(default = "default_settings_limit")]
    pub limit: usize,
}

fn default_settings_limit() -> usize {
    20
}

/// GET /api/v1/admin/settings/search?q=...&limit=20
///
/// Settings, sections and groups from the settings catalogue, typo tolerant
/// through Meilisearch. Only admins get admin-only entries; everyone gets their
/// own profile's.
pub async fn search_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<SettingsSearchQuery>,
) -> impl IntoResponse {
    let q = query.q.trim();
    if q.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "Search query cannot be empty" })),
        )
            .into_response();
    }
    let admin = auth.require_admin().is_ok();
    let limit = query.limit.clamp(1, 50);
    let on = SectionSet::ALL.without(state.runtime_config.disabled_sections().await);
    // The index does not know which sections are on, so ask for enough to still fill the page.
    let hits = match state.search.search_settings(q, admin, 100).await {
        Ok(mut hits) => {
            hits.retain(|h| settings_catalog::applies(&h.id, on));
            hits.truncate(limit);
            hits
        }
        Err(e) => {
            tracing::debug!(error = %e, "Settings search fell back to the catalogue");
            settings_catalog::fallback_search(q, admin, on, limit)
        }
    };
    Json(serde_json::json!({ "hits": hits })).into_response()
}

#[derive(Debug, Deserialize)]
pub struct SuggestionsQuery {
    #[serde(default)]
    pub q: String,
    pub media: Option<String>,
    #[serde(default = "default_suggestion_limit")]
    pub limit: i64,
}

fn default_suggestion_limit() -> i64 {
    8
}

/// GET /api/v1/admin/search/suggestions?q=...&media=movie,tv,book,livetv,iptv&limit=8
pub async fn suggestions(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<SuggestionsQuery>,
) -> impl IntoResponse {
    let media_types: Vec<String> = query
        .media
        .as_deref()
        .unwrap_or("movie,tv")
        .split(',')
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty() && auth.sections.has_title(m))
        .collect();
    let config = state.runtime_config.get().await;
    let iptv_languages = Some(config.iptv_language_filter.as_slice()).filter(|l| !l.is_empty());
    let request = search_suggestions::SuggestionRequest {
        query: &query.q,
        media_types: &media_types,
        kids: auth.is_kids,
        live_tv: auth.require_contributor().is_ok(),
        iptv_languages,
        limit: query.limit.clamp(1, 20),
    };
    match search_suggestions::suggest(&state.pool, &request).await {
        Ok(suggestions) => Json(serde_json::json!({ "suggestions": suggestions })).into_response(),
        Err(e) => {
            tracing::error!(error = %e, "Search suggestions failed");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

/// Get search backend status.
/// GET /api/v1/admin/search/status
pub async fn search_status(State(state): State<AppState>, auth: AuthUser) -> impl IntoResponse {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let status = state.search.status().await;
    Json(status).into_response()
}

/// Request to test a MeiliSearch connection.
#[derive(Debug, Deserialize)]
pub struct TestConnectionRequest {
    pub url: String,
    pub master_key: String,
}

/// Response from testing a MeiliSearch connection.
#[derive(Debug, Serialize)]
pub struct TestConnectionResponse {
    pub success: bool,
    pub message: String,
    pub version: Option<String>,
}

/// Test a MeiliSearch connection without affecting the running backend.
/// POST /api/v1/admin/search/test
pub async fn test_connection(
    auth: AuthUser,
    Json(payload): Json<TestConnectionRequest>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    // Try to create a client and get version info
    let client = match Client::new(&payload.url, Some(&payload.master_key)) {
        Ok(c) => c,
        Err(e) => {
            return Json(TestConnectionResponse {
                success: false,
                message: format!("Failed to create client: {}", e),
                version: None,
            })
            .into_response();
        }
    };

    // Try to get version to verify connection
    match client.get_version().await {
        Ok(version) => Json(TestConnectionResponse {
            success: true,
            message: "Connection successful".to_string(),
            version: Some(version.pkg_version),
        })
        .into_response(),
        Err(e) => Json(TestConnectionResponse {
            success: false,
            message: format!("Connection failed: {}", e),
            version: None,
        })
        .into_response(),
    }
}

/// Trigger a full reindex of all entities (including static pages/commands).
/// POST /api/v1/admin/search/reindex
pub async fn trigger_reindex(
    State(state): State<AppState>,
    auth: AuthUser,
    body: Option<axum::Json<SearchReindexPayload>>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    use kobbler_db::queue::JobContext;

    let payload = body.map(|b| b.0).unwrap_or_default();
    let description = if let Some(types) = &payload.entity_types {
        format!("Rebuilding search indexes: {}", types.join(", "))
    } else {
        "Rebuilding search indexes".to_string()
    };
    let context = JobContext::new(description);
    match kobbler_db::queue::enqueue(
        &state.pool,
        state.nats.publisher(),
        "search_reindex",
        serde_json::to_value(&payload).unwrap(),
        context,
    )
    .await
    {
        Ok(job_id) => Json(serde_json::json!({
            "message": "Reindex job enqueued",
            "job_id": job_id
        }))
        .into_response(),
        Err(e) => {
            tracing::error!(error = %e, "Failed to enqueue reindex job");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "Failed to start reindex" })),
            )
                .into_response()
        }
    }
}

/// Sync static content (pages, commands) to the search index.
/// POST /api/v1/admin/search/sync-static
///
/// This indexes pages and commands for fuzzy search in the command palette.
/// The reindex endpoint also syncs static content, but this endpoint is
/// faster for just updating pages/commands.
pub async fn sync_static(State(state): State<AppState>, auth: AuthUser) -> impl IntoResponse {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let pages = get_static_pages();
    let commands = get_static_commands();

    let pages_count = pages.len();
    let commands_count = commands.len();

    // Reindex pages
    if let Err(e) = state.search.reindex_all_pages(pages).await {
        tracing::error!(error = %e, "Failed to reindex pages");
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "error": "Failed to reindex pages" })),
        )
            .into_response();
    }

    // Reindex commands
    if let Err(e) = state.search.reindex_all_commands(commands).await {
        tracing::error!(error = %e, "Failed to reindex commands");
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "error": "Failed to reindex commands" })),
        )
            .into_response();
    }

    Json(serde_json::json!({
        "message": "Static content synced to search index",
        "pages_count": pages_count,
        "commands_count": commands_count
    }))
    .into_response()
}

//! Author and series want mode, metadata refresh and metadata application.

use axum::Json as AxumJson;
use axum::extract::{Json, Path, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use serde::Deserialize;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::{
    authors as authors_repo, books as books_repo, provider_reconcile, series as series_repo,
};

// =============================================================================
// Request Types
// =============================================================================

#[derive(Debug, Deserialize)]
pub struct ApplyAuthorMetadataRequest {
    pub provider: String,
    pub provider_id: String,
    pub provider_slug: Option<String>,
    pub image_url: Option<String>,
    pub bio: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ApplySeriesMetadataRequest {
    pub provider: String,
    pub provider_id: String,
    pub provider_slug: Option<String>,
    pub image_url: Option<String>,
    pub description: Option<String>,
    pub total_book_count: Option<i32>,
}

// =============================================================================
// Want Mode
// =============================================================================

#[derive(Debug, Deserialize)]
pub struct AutoWantRequest {
    pub auto_want_mode: String,
}

fn invalid_mode(valid: &[&str]) -> axum::response::Response {
    (
        StatusCode::BAD_REQUEST,
        format!("invalid auto_want_mode: must be one of {valid:?}"),
    )
        .into_response()
}

/// PUT /api/v1/library/authors/{author_id}/auto-want
pub async fn set_author_auto_want(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(author_id): Path<Uuid>,
    Json(payload): Json<AutoWantRequest>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    const VALID_MODES: &[&str] = &["none", "new_only", "all"];
    let mode = payload.auto_want_mode.as_str();
    if !VALID_MODES.contains(&mode) {
        return invalid_mode(VALID_MODES);
    }

    let previous = match authors_repo::get_for_enrich(&state.pool, author_id).await {
        Ok(Some(author)) => author.auto_want_mode,
        Ok(None) => return (StatusCode::NOT_FOUND, "author not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, author_id = %author_id, "failed to load author");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
    };
    if let Err(e) = authors_repo::set_auto_want_mode(&state.pool, author_id, mode).await {
        tracing::error!(error = %e, author_id = %author_id, "failed to set author want");
        return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
    }

    if mode == "none" {
        if let Err(e) = books_repo::clear_auto_wanted_for_author(&state.pool, author_id).await {
            tracing::warn!(error = %e, author_id = %author_id, "failed to clear auto-wanted books");
        }
    } else if previous == "none" {
        // Starting to want looks for the author's books now rather than at the
        // next scheduled sync.
        let _ = state
            .nats
            .publisher()
            .enqueue_job(
                "kobbler",
                "author_enrich",
                serde_json::json!({ "author_id": author_id }),
            )
            .await;
    }

    StatusCode::NO_CONTENT.into_response()
}

/// POST /api/v1/library/authors/{author_id}/refresh
/// Trigger metadata refresh for an author
pub async fn refresh_author_metadata(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(author_id): Path<Uuid>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    // Verify author exists
    let author_name = match authors_repo::get_name(&state.pool, author_id).await {
        Ok(Some(name)) => name,
        Ok(None) => return (StatusCode::NOT_FOUND, "author not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, "failed to fetch author");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
    };

    // Enqueue author enrichment job
    let _ = state
        .nats
        .publisher()
        .enqueue_job(
            "kobbler",
            "author_enrich",
            serde_json::json!({ "author_id": author_id }),
        )
        .await;

    AxumJson(serde_json::json!({
        "message": format!("Metadata refresh queued for author: {}", author_name)
    }))
    .into_response()
}

/// POST /api/v1/library/authors/{author_id}/apply-metadata
/// Apply metadata from a search result to an author (sets provider ID, etc.)
pub async fn apply_author_metadata(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(author_id): Path<Uuid>,
    Json(payload): Json<ApplyAuthorMetadataRequest>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    if payload.provider.is_empty() || payload.provider_id.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            "provider and provider_id are required",
        )
            .into_response();
    }

    let mut identifiers = serde_json::json!({ &payload.provider: payload.provider_id });
    let slug_key = format!("{}_slug", payload.provider);
    if let Some(ref slug) = payload.provider_slug {
        identifiers[&slug_key] = serde_json::json!(slug);
    }

    // Convert image_url to ImageMap
    let images = payload.image_url.as_ref().map(|url| {
        let mut map = kobbler_db::images::ImageMap::new();
        map.insert(
            "profile".to_string(),
            kobbler_db::images::ImageEntry {
                source_url: Some(url.clone()),
                ..Default::default()
            },
        );
        map
    });

    match authors_repo::apply_metadata(
        &state.pool,
        author_id,
        identifiers,
        images,
        payload.bio.as_deref(),
    )
    .await
    {
        Ok(true) => {
            tracing::info!(
                author_id = %author_id,
                provider = %payload.provider,
                provider_id = %payload.provider_id,
                "Applied metadata to author"
            );

            // Auto-trigger author enrichment to discover books/series
            let author_name: Option<String> = authors_repo::get_name(&state.pool, author_id)
                .await
                .ok()
                .flatten();
            let display =
                kobbler_db::queue::fetch_job_display(&state.pool, "author", author_id).await;
            let context = nats_jobs::JobContext::for_entity(
                "author",
                author_id,
                format!(
                    "Enriching author: {}",
                    author_name.as_deref().unwrap_or("Unknown")
                ),
            )
            .with_display_opt(display);
            if let Err(e) = kobbler_db::queue::enqueue(
                &state.pool,
                state.nats.publisher(),
                "author_enrich",
                serde_json::json!({ "author_id": author_id }),
                context,
            )
            .await
            {
                tracing::warn!(error = %e, author_id = %author_id, "Failed to enqueue author_enrich job");
            }

            StatusCode::NO_CONTENT.into_response()
        }
        Ok(false) => (StatusCode::NOT_FOUND, "author not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, author_id = %author_id, "Failed to apply author metadata");
            (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
        }
    }
}

// =============================================================================
// Series
// =============================================================================

/// PUT /api/v1/library/series/{series_id}/auto-want
pub async fn set_series_auto_want(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(series_id): Path<Uuid>,
    Json(payload): Json<AutoWantRequest>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    // 'inherit' follows the series' authors.
    const VALID_MODES: &[&str] = &["inherit", "none", "new_only", "all", "fill_gaps"];
    let mode = payload.auto_want_mode.as_str();
    if !VALID_MODES.contains(&mode) {
        return invalid_mode(VALID_MODES);
    }

    let previous = match series_repo::get_auto_want_mode(&state.pool, series_id).await {
        Ok(Some(previous)) => previous,
        Ok(None) => return (StatusCode::NOT_FOUND, "series not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, series_id = %series_id, "failed to load series");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
    };
    if let Err(e) = series_repo::set_auto_want_mode(&state.pool, series_id, mode).await {
        tracing::error!(error = %e, series_id = %series_id, "failed to set series want");
        return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
    }

    if mode == "none" {
        if let Err(e) = books_repo::clear_auto_wanted_for_series(&state.pool, series_id).await {
            tracing::warn!(error = %e, series_id = %series_id, "failed to clear auto-wanted books");
        }
    } else if matches!(previous.as_str(), "none" | "inherit") && mode != "inherit" {
        let _ = state
            .nats
            .publisher()
            .enqueue_job(
                "kobbler",
                "series_enrich",
                serde_json::json!({ "series_id": series_id }),
            )
            .await;
    }

    StatusCode::NO_CONTENT.into_response()
}

/// POST /api/v1/library/series/{series_id}/refresh
/// Trigger metadata refresh for a series
pub async fn refresh_series_metadata(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(series_id): Path<Uuid>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    // Verify series exists
    let series_name = match series_repo::get_name(&state.pool, series_id).await {
        Ok(Some(name)) => name,
        Ok(None) => return (StatusCode::NOT_FOUND, "series not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, "failed to fetch series");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
    };

    // Enqueue series enrichment job
    let _ = state
        .nats
        .publisher()
        .enqueue_job(
            "kobbler",
            "series_enrich",
            serde_json::json!({ "series_id": series_id }),
        )
        .await;

    AxumJson(serde_json::json!({
        "message": format!("Metadata refresh queued for series: {}", series_name)
    }))
    .into_response()
}

/// POST /api/v1/library/series/{series_id}/apply-metadata
/// Apply metadata from a search result to a series (sets provider ID, etc.)
pub async fn apply_series_metadata(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(series_id): Path<Uuid>,
    Json(payload): Json<ApplySeriesMetadataRequest>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    if payload.provider.is_empty() || payload.provider_id.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            "provider and provider_id are required",
        )
            .into_response();
    }

    // Get series name for job context
    let series_name: Option<String> = series_repo::get_name(&state.pool, series_id)
        .await
        .ok()
        .flatten();

    let mut identifiers = serde_json::json!({ &payload.provider: payload.provider_id });
    let slug_key = format!("{}_slug", payload.provider);
    if let Some(ref slug) = payload.provider_slug {
        identifiers[&slug_key] = serde_json::json!(slug);
    }

    // Convert image_url to ImageMap
    let images = payload.image_url.as_ref().map(|url| {
        let mut map = kobbler_db::images::ImageMap::new();
        map.insert(
            "cover".to_string(),
            kobbler_db::images::ImageEntry {
                source_url: Some(url.clone()),
                ..Default::default()
            },
        );
        map
    });

    match series_repo::apply_metadata(
        &state.pool,
        series_id,
        identifiers,
        images,
        payload.description.as_deref(),
        payload.total_book_count,
    )
    .await
    {
        Ok(true) => {
            tracing::info!(
                series_id = %series_id,
                provider = %payload.provider,
                provider_id = %payload.provider_id,
                "Applied metadata to series"
            );

            // Auto-trigger series enrichment to fetch all books
            let display =
                kobbler_db::queue::fetch_job_display(&state.pool, "series", series_id).await;
            let context = nats_jobs::JobContext::for_entity(
                "series",
                series_id,
                format!(
                    "Enriching series: {}",
                    series_name.as_deref().unwrap_or("Unknown")
                ),
            )
            .with_display_opt(display);
            if let Err(e) = kobbler_db::queue::enqueue(
                &state.pool,
                state.nats.publisher(),
                "series_enrich",
                serde_json::json!({ "series_id": series_id }),
                context,
            )
            .await
            {
                tracing::warn!(error = %e, series_id = %series_id, "Failed to enqueue series_enrich job");
            }

            StatusCode::NO_CONTENT.into_response()
        }
        Ok(false) => (StatusCode::NOT_FOUND, "series not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, series_id = %series_id, "Failed to apply series metadata");
            (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
        }
    }
}

/// GET /api/v1/library/provider-link-issues
/// Links reconcile could not settle on its own: Hardcover deleted something we hold
/// user data for (now unlinked), or merged two things we both hold user data for.
pub async fn list_provider_link_issues(
    State(state): State<AppState>,
    _auth: AuthUser,
) -> impl IntoResponse {
    match provider_reconcile::list_issues(&state.pool).await {
        Ok(rows) => AxumJson(rows).into_response(),
        Err(e) => {
            tracing::error!(error = %e, "failed to list provider link issues");
            (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
        }
    }
}

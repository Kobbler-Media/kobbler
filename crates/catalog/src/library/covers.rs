//! Cover-related route handlers.

use axum::extract::{Json, Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use std::path::PathBuf;
use tokio::fs;
use uuid::Uuid;

use kobbler_app::request_auth::{
    AuthUser, extract_bearer, extract_session_cookie, require_admin_token,
};
use kobbler_app::state::AppState;
use kobbler_db::images;
use kobbler_db::images::ImageType;
use kobbler_db::repositories::books;

use super::types::{CoverFromUrlRequest, CoverQuery};

/// Serve cover image for a book.
/// Supports authentication via query param, bearer token, or session cookie.
pub async fn cover(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<CoverQuery>,
    Path(book_id): Path<String>,
) -> impl IntoResponse {
    let token = query
        .token
        .as_deref()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| extract_bearer(&headers))
        .or_else(|| extract_session_cookie(&headers));

    // A playback token too: the Cast receiver shows a cast book's cover and holds no login.
    let allowed = match token {
        Some(token) => {
            require_admin_token(&state, &token).await.is_some()
                || matches!(
                    kobbler_db::repositories::playback_tokens::validate(&state.pool, &token).await,
                    Ok(Some(_))
                )
        }
        None => false,
    };
    if !allowed {
        return (StatusCode::UNAUTHORIZED, "unauthorized").into_response();
    }

    let book_id = match Uuid::parse_str(&book_id) {
        Ok(id) => id,
        Err(_) => return (StatusCode::BAD_REQUEST, "invalid book id").into_response(),
    };

    match images::load_book_cover(&state.pool, &state.config.storage_root, book_id).await {
        Some(bytes) => serve_cover_bytes(bytes),
        None => (StatusCode::NOT_FOUND, "cover not found").into_response(),
    }
}

/// Serve the extracted cover image for a book (from ebook file).
/// Uses the same auth pattern as `cover()`.
pub async fn extracted_cover(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<CoverQuery>,
    Path(book_id): Path<String>,
) -> impl IntoResponse {
    let token = query
        .token
        .as_deref()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| extract_bearer(&headers))
        .or_else(|| extract_session_cookie(&headers));

    if let Some(token) = token {
        if require_admin_token(&state, &token).await.is_none() {
            return (StatusCode::UNAUTHORIZED, "unauthorized").into_response();
        }
    } else {
        return (StatusCode::UNAUTHORIZED, "unauthorized").into_response();
    }

    let book_id = match Uuid::parse_str(&book_id) {
        Ok(id) => id,
        Err(_) => return (StatusCode::BAD_REQUEST, "invalid book id").into_response(),
    };

    let extracted_path = images::local_image_path(
        &state.config.storage_root,
        ImageType::BookExtracted,
        book_id,
    );
    match fs::read(&extracted_path).await {
        Ok(bytes) => serve_cover_bytes(bytes),
        Err(_) => (StatusCode::NOT_FOUND, "no extracted cover").into_response(),
    }
}

/// Copy the extracted cover to the primary cover location (`covers/{book_id}.jpg`).
/// This makes it the highest-priority cover for the book.
pub async fn use_extracted_cover(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    // Verify the book exists
    match books::exists(&state.pool, book_id).await {
        Ok(false) => return (StatusCode::NOT_FOUND, "book not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, "Failed to check book existence");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
        Ok(true) => {}
    }

    // Read extracted cover
    let extracted_path = images::local_image_path(
        &state.config.storage_root,
        ImageType::BookExtracted,
        book_id,
    );
    let cover_bytes = match fs::read(&extracted_path).await {
        Ok(bytes) => bytes,
        Err(_) => return (StatusCode::NOT_FOUND, "no extracted cover").into_response(),
    };

    store_cover_response(&state, book_id, &cover_bytes).await
}

/// Helper to serve cover bytes with correct content type
fn serve_cover_bytes(bytes: Vec<u8>) -> Response {
    let content_type = infer::get(&bytes)
        .map(|t| t.mime_type())
        .unwrap_or("application/octet-stream");
    (StatusCode::OK, [("Content-Type", content_type)], bytes).into_response()
}

/// Makes these bytes the book's cover.
async fn store_cover(state: &AppState, book_id: Uuid, bytes: &[u8]) -> Result<(), String> {
    let dir = PathBuf::from(&state.config.storage_root).join("covers");
    fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("failed to create covers directory: {e}"))?;
    fs::write(dir.join(format!("{book_id}.jpg")), bytes)
        .await
        .map_err(|e| format!("failed to write cover: {e}"))?;
    images::mark_cached(&state.pool, "books", book_id, "cover")
        .await
        .map_err(|e| format!("failed to record cover: {e}"))
}

async fn store_cover_response(state: &AppState, book_id: Uuid, bytes: &[u8]) -> Response {
    match store_cover(state, book_id, bytes).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => {
            tracing::error!(error = %e, %book_id, "Failed to save cover");
            (StatusCode::INTERNAL_SERVER_ERROR, "failed to save cover").into_response()
        }
    }
}

async fn download(url: &str) -> Result<Vec<u8>, String> {
    let response = kobbler_core::http::new_client()
        .get(url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| format!("failed to fetch cover: {e}"))?;
    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("failed to read cover: {e}"))?;
    Ok(bytes.to_vec())
}

pub async fn save_cover_from_url(state: &AppState, book_id: Uuid, url: &str) -> Result<(), String> {
    store_cover(state, book_id, &download(url).await?).await
}

/// Set cover from a URL.
pub async fn cover_from_url(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
    Json(request): Json<CoverFromUrlRequest>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    // Verify the book exists
    match books::exists(&state.pool, book_id).await {
        Ok(false) => return (StatusCode::NOT_FOUND, "book not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, "Failed to check book existence");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
        Ok(true) => {}
    }

    let cover_bytes = match download(&request.url).await {
        Ok(bytes) => bytes,
        Err(e) => {
            tracing::warn!(error = %e, "Failed to fetch cover from URL");
            return (StatusCode::BAD_REQUEST, "failed to fetch cover").into_response();
        }
    };

    store_cover_response(&state, book_id, &cover_bytes).await
}

/// Upload a cover file via multipart form.
pub async fn upload_cover(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(book_id): Path<Uuid>,
    mut multipart: axum::extract::Multipart,
) -> impl IntoResponse {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    // Verify the book exists
    match books::exists(&state.pool, book_id).await {
        Ok(false) => return (StatusCode::NOT_FOUND, "book not found").into_response(),
        Err(e) => {
            tracing::error!(error = %e, "Failed to check book existence");
            return (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response();
        }
        Ok(true) => {}
    }

    // Extract the cover file from multipart
    let mut cover_bytes: Option<Vec<u8>> = None;
    while let Ok(Some(field)) = multipart.next_field().await {
        if field.name() == Some("cover") {
            match field.bytes().await {
                Ok(bytes) => cover_bytes = Some(bytes.to_vec()),
                Err(e) => {
                    tracing::warn!("Failed to read cover bytes: {}", e);
                    return (StatusCode::BAD_REQUEST, "failed to read cover").into_response();
                }
            }
            break;
        }
    }

    let cover_bytes = match cover_bytes {
        Some(bytes) => bytes,
        None => return (StatusCode::BAD_REQUEST, "no cover file provided").into_response(),
    };

    store_cover_response(&state, book_id, &cover_bytes).await
}

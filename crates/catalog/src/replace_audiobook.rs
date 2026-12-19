//! Replacing a book's audiobook. The unit is every track of the book, not the
//! one picked: a book holds one edition of the audio (`audio::book_editions`
//! moves others out), so its tracks are the one release Kobload downloaded,
//! rejects and searches for again.

use axum::http::StatusCode;
use axum::response::{IntoResponse, Json, Response};
use nats_jobs::JobContext;
use serde_json::json;
use uuid::Uuid;

use super::downloads::{ReplaceFileRequest, build_rejection_entry};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_db::repositories::{RepositoryError, audiobook_files, audiobook_replace, books};

fn error(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

fn internal(e: RepositoryError) -> Response {
    tracing::error!(error = %e, "Failed to replace audiobook");
    error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
}

pub async fn replace_audiobook(
    state: &AppState,
    auth: &AuthUser,
    book_id: Uuid,
    body: ReplaceFileRequest,
) -> Response {
    match audiobook_files::get_by_id_for_book(&state.pool, body.file_id, book_id).await {
        Ok(Some(_)) => {}
        Ok(None) => return error(StatusCode::NOT_FOUND, "File not found"),
        Err(e) => return internal(e),
    }
    let release = match audiobook_replace::release_metadata(&state.pool, book_id).await {
        Ok(release) => release,
        Err(e) => return internal(e),
    };
    let rejection = build_rejection_entry(release.as_ref(), body.reason.as_deref());

    match kobbler_app::library_delete::audiobook::remove(state, book_id).await {
        Ok(None) => {}
        Ok(Some(reason)) => {
            let _ = state
                .library_events
                .send(LibraryEvent::library_updated(Some(book_id)));
            return error(StatusCode::CONFLICT, reason);
        }
        Err(e) => return internal(e),
    }

    let wanted = async {
        let mut tx = state.pool.begin().await?;
        books::add_rejected_release(&mut *tx, book_id, rejection).await?;
        books::want_format_again(&mut *tx, book_id, "audiobook").await?;
        tx.commit().await?;
        Ok::<_, RepositoryError>(())
    };
    if let Err(e) = wanted.await {
        return internal(e);
    }

    // `format` limits the search to the audio, and lets it run although the
    // book may still hold its ebook.
    if let Err(e) = kobbler_db::queue::enqueue(
        &state.pool,
        state.nats.publisher(),
        "book_want",
        json!({
            "book_id": book_id,
            "user_id": auth.user_id,
            "manual": true,
            "format": "audiobook",
        }),
        JobContext::for_entity("book", book_id, "Replacing audiobook".to_string()),
    )
    .await
    {
        tracing::error!(error = %e, book_id = %book_id, "Failed to queue the audiobook's want");
        return error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to queue the search",
        );
    }

    let _ = state
        .library_events
        .send(LibraryEvent::library_updated(Some(book_id)));
    Json(json!({ "status": "replaced", "entity_id": book_id, "media_type": "audiobook" }))
        .into_response()
}

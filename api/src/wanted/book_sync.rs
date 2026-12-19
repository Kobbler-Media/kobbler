//! Keeps a book's want and its Kobload patterns in step. An imported book
//! goes back to 'none' with its file, so that is what an upgrade watch holds.

use nats_jobs::{JobContext, Publisher};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use super::want_sync::{self, is_active};
use kobbler_db::repositories::books;

pub fn should_have_pattern(want_status: &str, has_file: bool) -> bool {
    want_sync::should_have_pattern(want_status, has_file, "none")
}

/// A book that loses its last file is wanted again if it was wanted; otherwise
/// its patterns have nothing left to upgrade and go.
pub async fn on_file_removed(
    pool: &PgPool,
    publisher: &Publisher,
    book_id: Uuid,
) -> kobbler_db::repositories::Result<()> {
    let Some(state) = books::sync_states(pool, &[book_id]).await?.pop() else {
        return Ok(());
    };
    if state.has_file {
        return Ok(());
    }
    if is_active(&state.want_status) {
        books::set_want_status(pool, book_id, "wanted").await?;
        want_sync::queue(
            pool,
            publisher,
            "book_want",
            ("book_id", book_id),
            json!({ "book_id": book_id }),
            JobContext::for_entity("book", book_id, "Wanting book".to_string()),
        )
        .await;
    } else {
        super::book_source::delete_book_patterns(publisher, book_id).await;
    }
    Ok(())
}

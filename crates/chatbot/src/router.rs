//! Every endpoint this crate serves. Registering them here compiles their handlers here too,
//! rather than all in `api`.

use crate::http;
use axum::Router;
use axum::routing::{delete, get, patch, post};
use kobbler_app::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        // Chat (Meilisearch RAG proxy)
        .route(
            "/api/v1/admin/chat/completions",
            post(http::chat::chat_completions),
        )
        .route("/api/v1/admin/chat/status", get(http::chat::chat_status))
        // Chat identities (bot ↔ kobbler user bindings)
        .route(
            "/api/v1/admin/chat/identities",
            get(http::chat_identities::list_chat_identities)
                .post(http::chat_identities::create_chat_identity),
        )
        .route(
            "/api/v1/admin/chat/identities/{identity_id}",
            patch(http::chat_identities::update_chat_identity)
                .delete(http::chat_identities::delete_chat_identity),
        )
        .route(
            "/api/v1/admin/chat/pairings/{pairing_id}",
            delete(http::chat_identities::reject_chat_pairing),
        )
        .route(
            "/api/v1/admin/chat/pairings/{pairing_id}/approve",
            post(http::chat_identities::approve_chat_pairing),
        )
        // Chat bot webhook — unauthenticated, verified by the transport itself
        .route(
            "/api/v1/chat/{transport}/webhook",
            post(http::webhook::chat_webhook),
        )
}

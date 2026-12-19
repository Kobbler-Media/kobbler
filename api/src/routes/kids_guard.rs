//! Turns Kids profiles away from surfaces with no per-title rating.

use crate::request_auth::extract_bearer;
use crate::request_auth::extract_session_cookie;
use crate::request_auth::require_auth_token;
use crate::state::AppState;
use axum::body::Body;
use axum::extract::Request;
use axum::extract::State;
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::IntoResponse;
use axum::response::Response;

/// Surfaces with no per-title rating to judge by: live channels, sports, chat, raw
/// provider metadata search (any title TMDB knows), and the library activity log. Prefixes, so every sub-route is covered.
const KIDS_BLOCKED_PREFIXES: &[&str] = &[
    "/api/v1/admin/livetv",
    "/api/v1/admin/iptv",
    "/api/v1/admin/chat",
    "/api/v1/chat",
    "/api/v1/admin/video-metadata",
    "/api/v1/library/activity",
    "/api/v1/admin/sports",
];

fn kids_blocked(path: &str) -> bool {
    KIDS_BLOCKED_PREFIXES.iter().any(|prefix| {
        path.strip_prefix(prefix)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    })
}

pub async fn deny_kids_surfaces(
    State(state): State<AppState>,
    request: Request<Body>,
    next: Next,
) -> Response {
    if kids_blocked(request.uri().path()) {
        let token = extract_bearer(request.headers())
            .or_else(|| extract_session_cookie(request.headers()))
            .unwrap_or_default();
        if let Some((_, _, true)) = require_auth_token(&state, &token).await {
            return (StatusCode::FORBIDDEN, "not available on a Kids profile").into_response();
        }
    }
    next.run(request).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_every_live_and_chat_route_and_nothing_else() {
        for path in [
            "/api/v1/admin/livetv/channels",
            "/api/v1/admin/iptv/channels/42/play",
            "/api/v1/admin/chat/completions",
            "/api/v1/chat/inbound",
            "/api/v1/admin/video-metadata/search/movies",
            "/api/v1/library/activity",
        ] {
            assert!(kids_blocked(path), "{path}");
        }
        for path in [
            "/api/v1/admin/movies",
            "/api/v1/admin/tv/shows",
            "/api/v1/admin/chatter",
            "/api/v1/admin/me",
        ] {
            assert!(!kids_blocked(path), "{path}");
        }
    }
}

//! Only admins and contributors change the library, and only admins remove from it.
//! Enforced here by path rather than in each handler, so a route added later is covered
//! without anyone remembering to.

use axum::{
    body::Body,
    extract::{Request, State},
    http::{Method, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
};

use crate::request_auth::{extract_bearer, extract_session_cookie, require_auth_token};
use crate::state::AppState;

const LIBRARY_PREFIXES: &[&str] = &[
    "/api/v1/admin/movies",
    "/api/v1/admin/tv",
    "/api/v1/admin/sports",
];

/// Writes that belong to the viewer, not the library: what they watched, where they
/// stopped, how they rated it, and the subtitle a player fetches mid-playback.
const OWN_SUFFIXES: &[&str] = &[
    "/watch-state",
    "/watch-state/position",
    "/rating",
    "/subtitles/search",
];

/// Mixes the viewer's own watch marks with library edits; the handler checks per action.
const PER_ACTION_PATHS: &[&str] = &["/api/v1/admin/tv/episodes/bulk"];

/// A DELETE here drops a want rather than anything in the library.
const WANT_SUFFIXES: &[&str] = &["/want", "/want-all-missing"];

#[derive(Debug, PartialEq)]
enum Needs {
    Editor,
    Admin,
}

fn needs(method: &Method, path: &str) -> Option<Needs> {
    if matches!(*method, Method::GET | Method::HEAD | Method::OPTIONS) {
        return None;
    }
    let in_library = LIBRARY_PREFIXES.iter().any(|prefix| {
        path.strip_prefix(prefix)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    });
    if !in_library
        || OWN_SUFFIXES.iter().any(|suffix| path.ends_with(suffix))
        || PER_ACTION_PATHS.contains(&path)
    {
        return None;
    }
    if *method == Method::DELETE && !WANT_SUFFIXES.iter().any(|suffix| path.ends_with(suffix)) {
        return Some(Needs::Admin);
    }
    Some(Needs::Editor)
}

pub async fn require_editor(
    State(state): State<AppState>,
    request: Request<Body>,
    next: Next,
) -> Response {
    if let Some(needed) = needs(request.method(), request.uri().path()) {
        let token = extract_bearer(request.headers())
            .or_else(|| extract_session_cookie(request.headers()))
            .unwrap_or_default();
        let Some(user) = require_auth_token(&state, &token).await else {
            return StatusCode::UNAUTHORIZED.into_response();
        };
        let refusal = match needed {
            Needs::Admin if user.role != "admin" => Some("only admins remove from the library"),
            Needs::Editor if user.role != "admin" && user.role != "contributor" => {
                Some("only admins and contributors edit the library")
            }
            _ => None,
        };
        if let Some(reason) = refusal {
            return (StatusCode::FORBIDDEN, reason).into_response();
        }
    }
    next.run(request).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn library_writes_need_an_editor_removals_an_admin_and_a_viewers_own_neither() {
        use Needs::{Admin, Editor};
        for (method, path, expected) in [
            (Method::PATCH, "/api/v1/admin/movies/1", Some(Editor)),
            (Method::DELETE, "/api/v1/admin/movies/1", Some(Admin)),
            (
                Method::DELETE,
                "/api/v1/admin/movies/1/files/2",
                Some(Admin),
            ),
            (Method::DELETE, "/api/v1/admin/tv/shows/1", Some(Admin)),
            (Method::DELETE, "/api/v1/admin/sports/events/1", Some(Admin)),
            (Method::POST, "/api/v1/admin/sports/leagues", Some(Editor)),
            (Method::POST, "/api/v1/admin/movies/1/want", Some(Editor)),
            (Method::DELETE, "/api/v1/admin/movies/1/want", Some(Editor)),
            (
                Method::DELETE,
                "/api/v1/admin/tv/shows/1/want-all-missing",
                Some(Editor),
            ),
            (Method::GET, "/api/v1/admin/movies/1", None),
            (Method::PUT, "/api/v1/admin/movies/1/watch-state", None),
            (
                Method::PATCH,
                "/api/v1/admin/tv/episodes/1/watch-state/position",
                None,
            ),
            (Method::PUT, "/api/v1/admin/tv/shows/1/rating", None),
            (Method::DELETE, "/api/v1/admin/tv/shows/1/rating", None),
            (
                Method::POST,
                "/api/v1/admin/movies/1/subtitles/search",
                None,
            ),
            (Method::POST, "/api/v1/admin/tv/episodes/bulk", None),
            (Method::POST, "/api/v1/admin/tvx", None),
        ] {
            assert_eq!(needs(&method, path), expected, "{method} {path}");
        }
    }
}

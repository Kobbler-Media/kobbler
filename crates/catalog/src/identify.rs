use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_metadata::identify;
use kobbler_metadata::identify::merge::{Filter, Kind};
use kobbler_metadata::identify::{Domain, Search};

#[derive(Debug, Deserialize)]
pub struct IdentifyQuery {
    #[serde(default)]
    pub q: String,
    pub domain: String,
    #[serde(rename = "type")]
    pub kind: Option<String>,
    pub year: Option<String>,
    /// Comma-separated provider ids; absent means every enabled provider.
    pub sources: Option<String>,
}

fn bad(msg: &str) -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(serde_json::json!({ "error": msg })),
    )
        .into_response()
}

/// GET /api/v1/admin/identify/search?q=&domain=video|books|sports&type=&year=&sources=
pub async fn search(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(params): Query<IdentifyQuery>,
) -> Response {
    if let Err(e) = auth.require_contributor() {
        return e.into_response();
    }
    let q = params.q.trim();
    if q.is_empty() {
        return bad("Query parameter 'q' is required");
    }
    let domain = match params.domain.as_str() {
        "video" => Domain::Video,
        "books" => Domain::Books,
        "sports" => Domain::Sports,
        _ => return bad("domain must be video, books or sports"),
    };
    let kind = match params
        .kind
        .as_deref()
        .filter(|k| !k.is_empty() && *k != "any")
    {
        None => None,
        Some(k) => match Kind::parse(k) {
            Some(kind) if kind.domain() == domain => Some(kind),
            _ => return bad("type does not belong to this domain"),
        },
    };
    let year = match params.year.as_deref().filter(|y| !y.is_empty()) {
        None => None,
        Some(y) => match y.parse::<i32>() {
            Ok(y) => Some(y),
            Err(_) => return bad("year must be a number"),
        },
    };
    let only: Option<Vec<String>> = params
        .sources
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(|s| s.split(',').map(|p| p.trim().to_string()).collect());

    let outcome = identify::search(
        &state.pool,
        Search {
            q,
            domain,
            filter: Filter { kind, year },
            only: only.as_deref(),
        },
    )
    .await;
    Json(serde_json::json!({
        "providers": outcome.providers,
        "results": outcome.results,
    }))
    .into_response()
}

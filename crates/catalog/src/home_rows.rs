//! Arranging the discover rows of Home.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::home_rows as saved;
use kobbler_search::home_rows::{self, RowInput};
use serde::Deserialize;
use serde_json::json;
use tracing::warn;

#[derive(Deserialize)]
pub struct Arrangement {
    rows: Vec<RowInput>,
}

fn failed(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

/// GET /api/v1/admin/discover/rows
pub async fn get(State(state): State<AppState>, _auth: AuthUser) -> Response {
    let services = state.runtime_config.get().await.discover_streaming_services;
    match home_rows::layout(&state.pool, &services).await {
        Ok(rows) => Json(json!({ "rows": rows })).into_response(),
        Err(e) => failed(
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("Failed to read the rows: {e}"),
        ),
    }
}

/// PUT /api/v1/admin/discover/rows
pub async fn put(
    state: State<AppState>,
    auth: AuthUser,
    Json(body): Json<Arrangement>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let services = state.runtime_config.get().await.discover_streaming_services;
    let rows = match home_rows::arrange(body.rows, &services) {
        Ok(rows) => rows,
        Err(message) => return failed(StatusCode::BAD_REQUEST, message),
    };
    if let Err(e) = saved::replace(&state.pool, &rows).await {
        return failed(
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("Failed to save the rows: {e}"),
        );
    }
    if let Err(e) = state
        .nats
        .publisher()
        .enqueue_job("kobbler", "discover_sync", json!({}))
        .await
    {
        warn!("Rows saved, but filling them could not be queued: {e}");
    }
    get(state, auth).await
}

//! Linking kobbler profiles to the people on a Plex server, whose watch state then syncs both ways.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use rand::distr::{Alphanumeric, SampleString};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use kobbler_acquire::plex_sync::client::{PlexError, PlexServer, PlexTv};
use kobbler_acquire::plex_sync::sync::client_id;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::plex_sync;

/// The owner's account on their own server is always 1; Home users keep their plex.tv id.
const OWNER_ACCOUNT_ID: i64 = 1;

#[derive(Deserialize)]
pub struct ServerBody {
    pub base_url: String,
    pub token: String,
}

#[derive(Deserialize)]
pub struct LinkBody {
    pub plex_user_id: i64,
    #[serde(default)]
    pub pin: Option<String>,
}

/// GET /api/v1/admin/plex
pub async fn get_status(State(state): State<AppState>, auth: AuthUser) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let server = match plex_sync::get_server(&state.pool).await {
        Ok(Some(s)) => s,
        Ok(None) => {
            return Json(json!({ "server": null, "links": [], "plex_users": [] })).into_response();
        }
        Err(e) => return internal(e),
    };
    let links = match plex_sync::list_links(&state.pool).await {
        Ok(l) => l,
        Err(e) => return internal(e),
    };
    let plex_tv = PlexTv::new(&state.config.plex_tv_url, &client_id(&server));
    let (plex_users, plex_users_error) = match plex_tv.home_users(&server.admin_token).await {
        Ok(users) => (users, None),
        Err(e) => (Vec::new(), Some(e.to_string())),
    };
    Json(json!({
        "server": {
            "base_url": server.base_url,
            "machine_id": server.machine_id,
            "webhook_path": format!("/api/v1/plex/webhook/{}", server.webhook_secret),
        },
        "links": links,
        "plex_users": plex_users,
        "plex_users_error": plex_users_error,
    }))
    .into_response()
}

/// PUT /api/v1/admin/plex/server
pub async fn connect_server(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<ServerBody>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let base_url = body.base_url.trim().trim_end_matches('/');
    let token = body.token.trim();
    if base_url.is_empty() || token.is_empty() {
        return error(StatusCode::BAD_REQUEST, "Server URL and token are required");
    }
    let existing = match plex_sync::get_server(&state.pool).await {
        Ok(s) => s,
        Err(e) => return internal(e),
    };
    let secret = existing.map_or_else(
        || Alphanumeric.sample_string(&mut rand::rng(), 32),
        |s| s.webhook_secret,
    );
    let plex = PlexServer::new(base_url, "kobbler-setup");
    let machine_id = match plex.machine_id().await {
        Ok(id) => id,
        Err(e) => return plex_error(e, "Plex did not answer at that URL"),
    };
    if let Err(e) = plex.sections(token).await {
        return plex_error(e, "Plex rejected the token");
    }
    if let Err(e) =
        plex_sync::upsert_server(&state.pool, base_url, token, &machine_id, &secret).await
    {
        return internal(e);
    }
    get_status(State(state), auth).await
}

/// DELETE /api/v1/admin/plex/server
pub async fn disconnect_server(State(state): State<AppState>, auth: AuthUser) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    match plex_sync::delete_server(&state.pool).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => internal(e),
    }
}

/// PUT /api/v1/admin/plex/links/{user_id}
///
/// Fetches the person's own server token — with their PIN when the profile has one — and keeps
/// only the token.
pub async fn link_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
    Json(body): Json<LinkBody>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let server = match plex_sync::get_server(&state.pool).await {
        Ok(Some(s)) => s,
        Ok(None) => return error(StatusCode::CONFLICT, "Connect a Plex server first"),
        Err(e) => return internal(e),
    };
    let plex_tv = PlexTv::new(&state.config.plex_tv_url, &client_id(&server));
    let users = match plex_tv.home_users(&server.admin_token).await {
        Ok(u) => u,
        Err(e) => return plex_error(e, "Plex rejected the server token"),
    };
    let Some(plex_user) = users.into_iter().find(|u| u.id == body.plex_user_id) else {
        return error(StatusCode::NOT_FOUND, "No such Plex Home user");
    };
    let (token, account_id) = if plex_user.admin {
        (server.admin_token.clone(), OWNER_ACCOUNT_ID)
    } else {
        let pin = body.pin.as_deref().map(str::trim).filter(|p| !p.is_empty());
        let user_token = match plex_tv
            .switch(&server.admin_token, &plex_user.uuid, pin)
            .await
        {
            Ok(t) => t,
            Err(e) => return plex_error(e, "Plex refused the PIN"),
        };
        let token = match plex_tv.server_token(&user_token, &server.machine_id).await {
            Ok(Some(t)) => t,
            Ok(None) => {
                return error(
                    StatusCode::CONFLICT,
                    "That Plex user has no access to this server",
                );
            }
            Err(e) => return plex_error(e, "Plex would not list the user's servers"),
        };
        (token, plex_user.id)
    };
    if let Err(e) = plex_sync::upsert_link(
        &state.pool,
        user_id,
        plex_user.id,
        account_id,
        &plex_user.title,
        &token,
    )
    .await
    {
        return internal(e);
    }
    enqueue_sync(&state, json!({ "plex_account_id": account_id })).await;
    get_status(State(state), auth).await
}

/// DELETE /api/v1/admin/plex/links/{user_id}
pub async fn unlink_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    match plex_sync::delete_link(&state.pool, user_id).await {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::NOT_FOUND, "That profile is not linked"),
        Err(e) => internal(e),
    }
}

/// POST /api/v1/admin/plex/sync
pub async fn sync_now(State(state): State<AppState>, auth: AuthUser) -> Response {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    enqueue_sync(&state, json!({ "everyone": true })).await;
    StatusCode::ACCEPTED.into_response()
}

pub async fn enqueue_sync(state: &AppState, payload: serde_json::Value) {
    if let Err(e) = state
        .nats
        .publisher()
        .enqueue_job("kobbler", "plex_sync", payload)
        .await
    {
        tracing::warn!("Failed to enqueue Plex sync: {e}");
    }
}

// Plex turning a token or PIN down is bad input, not our session ending: a 401 here would
// sign the admin out of kobbler.
fn plex_error(e: PlexError, refused: &str) -> Response {
    match e {
        PlexError::Refused(s) if s == StatusCode::UNAUTHORIZED || s == StatusCode::FORBIDDEN => {
            error(StatusCode::BAD_REQUEST, refused)
        }
        e => error(StatusCode::BAD_GATEWAY, &e.to_string()),
    }
}

fn error(status: StatusCode, msg: &str) -> Response {
    (status, Json(json!({ "error": msg }))).into_response()
}

fn internal(e: impl std::fmt::Display) -> Response {
    error(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string())
}

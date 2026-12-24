//! A person's own menu.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_core::sections::{self, MenuEntry, MenuPrefs};
use kobbler_db::repositories::{RepositoryError, users};
use serde::Serialize;
use uuid::Uuid;

#[derive(Serialize)]
pub struct MenuResponse {
    /// Everything this profile can have in its menu.
    pub menu: Vec<MenuEntry>,
    /// Whether the order is the person's own. Until it is, each app has its usual one.
    pub menu_ordered: bool,
}

pub async fn menu_for(state: &AppState, user_id: Uuid) -> Result<MenuResponse, RepositoryError> {
    let (is_kids, prefs) = users::menu_prefs(&state.pool, user_id)
        .await?
        .unwrap_or_default();
    let disabled = state.runtime_config.disabled_sections().await;
    Ok(MenuResponse {
        menu: sections::menu(disabled, is_kids, prefs.as_ref()),
        menu_ordered: prefs.is_some_and(|p| !p.order.is_empty()),
    })
}

/// PUT /api/v1/admin/me/menu. An empty order and nothing hidden goes back to the default.
pub async fn update_menu(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(prefs): Json<MenuPrefs>,
) -> impl IntoResponse {
    if let Some(id) = prefs.invalid_id() {
        return (
            StatusCode::BAD_REQUEST,
            format!("not a menu entry, or listed twice: {id}"),
        )
            .into_response();
    }
    let stored = Some(&prefs).filter(|p| **p != MenuPrefs::default());
    let saved = async {
        users::update_menu(&state.pool, auth.user_id, stored).await?;
        menu_for(&state, auth.user_id).await
    };
    match saved.await {
        Ok(menu) => {
            let _ = state.library_events.send(LibraryEvent::MenuChanged {
                user_id: Some(auth.user_id),
            });
            Json(menu).into_response()
        }
        Err(e) => {
            tracing::error!(error = %e, "failed to save menu");
            (StatusCode::INTERNAL_SERVER_ERROR, "database error").into_response()
        }
    }
}

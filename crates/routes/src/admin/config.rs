//! System configuration handlers.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use tracing::{error, info, warn};

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_core::runtime_config::RuntimeConfigUpdate;
use kobbler_core::sections::Section;

/// Koblem is wired for one specific hardware setup, down to GPU gating with no
/// non-DB way to edit it, so its settings fields stay hidden in the UI unless
/// explicitly opted into.
fn is_koblem_ui_enabled() -> bool {
    std::env::var("KOBLEM_UI_ENABLED")
        .ok()
        .filter(|s| s == "1")
        .is_some()
}

/// Get the current runtime configuration.
pub async fn get_config(State(state): State<AppState>, auth: AuthUser) -> impl IntoResponse {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    let config = state.runtime_config.get().await;
    let mut value = serde_json::to_value(&config).unwrap_or_default();
    if let Some(obj) = value.as_object_mut() {
        obj.insert(
            "koblem_ui_enabled".to_string(),
            serde_json::Value::Bool(is_koblem_ui_enabled()),
        );
    }
    Json(value).into_response()
}

/// Starts the check a section missed while it was off, rather than leaving it empty until the
/// next scheduled one.
async fn catch_up(state: &AppState, turned_on: impl Iterator<Item = Section>) {
    let jobs: std::collections::BTreeSet<&str> = turned_on
        .map(|section| match section {
            Section::Livetv => "livetv_guide_sync",
            Section::Iptv => "iptv_sync_check",
            _ => "media_root_scan_check",
        })
        .collect();
    for job in jobs {
        let publisher = state.nats.publisher();
        if let Err(e) = publisher
            .enqueue_job("kobbler", job, serde_json::json!({}))
            .await
        {
            warn!(error = %e, job, "Failed to start the check for a section turned back on");
        }
    }
}

/// Update the runtime configuration.
pub async fn update_config(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(payload): Json<RuntimeConfigUpdate>,
) -> impl IntoResponse {
    if let Err(e) = auth.require_admin() {
        return e.into_response();
    }
    // Capture old meili settings to detect changes
    let old_config = state.runtime_config.get().await;
    let old_meili_url = old_config.meili_url.clone();
    let old_meili_master_key = old_config.meili_master_key.clone();

    // Check if meili settings are being updated
    let meili_url_changed = payload.meili_url.is_some();
    let meili_key_changed = payload.meili_master_key.is_some();

    match state.runtime_config.update(payload).await {
        Ok(()) => {
            let config = state.runtime_config.get().await;

            if config.semantic_search_enabled != old_config.semantic_search_enabled {
                let description = match config.semantic_search_enabled {
                    true => "Building summary and artwork vectors for semantic search",
                    false => "Removing semantic search vectors",
                };
                if let Err(e) = kobbler_db::queue::enqueue(
                    &state.pool,
                    state.nats.publisher(),
                    kobbler_db::queue::payloads::SEARCH_VECTORS_JOB,
                    serde_json::json!({}),
                    kobbler_db::queue::JobContext::new(description),
                )
                .await
                {
                    error!(error = %e, "Failed to enqueue search vector job");
                }
            }

            if (&config.discover_language, &config.discover_region)
                != (&old_config.discover_language, &old_config.discover_region)
                && let Err(e) = kobbler_db::queue::enqueue(
                    &state.pool,
                    state.nats.publisher(),
                    "discover_sync",
                    serde_json::json!({}),
                    kobbler_db::queue::JobContext::new("Refreshing the rows of Home"),
                )
                .await
            {
                error!(error = %e, "Failed to enqueue discover sync");
            }

            if config.disabled_sections != old_config.disabled_sections {
                let _ = state
                    .library_events
                    .send(LibraryEvent::MenuChanged { user_id: None });
                let turned_on = old_config
                    .disabled_sections
                    .iter()
                    .filter(|s| !config.disabled_sections.contains(s));
                catch_up(&state, turned_on.copied()).await;
            }

            // If meili settings changed, reconfigure the search backend
            if meili_url_changed || meili_key_changed {
                let new_url = config.meili_url.as_deref();
                let new_key = config.meili_master_key.as_deref();

                // Only reconfigure if we have both URL and key
                if let (Some(url), Some(key)) = (new_url, new_key) {
                    // Check if values actually changed
                    let url_changed = old_meili_url.as_deref() != Some(url);
                    let key_changed = old_meili_master_key.as_deref() != Some(key);

                    if url_changed || key_changed {
                        info!(url = %url, "Reconfiguring search backend");
                        if let Err(e) = state.search.reconfigure(url, key).await {
                            warn!(error = %e, "Failed to reconfigure search backend");
                            // Don't fail the config update - search will use old settings
                        }
                    }
                }
            }

            Json(config).into_response()
        }
        Err(kobbler_core::runtime_config::RuntimeConfigError::Validation(message)) => {
            (StatusCode::BAD_REQUEST, message).into_response()
        }
        Err(e) => {
            error!(error = %e, "Failed to update config");
            (StatusCode::INTERNAL_SERVER_ERROR, "failed to update config").into_response()
        }
    }
}

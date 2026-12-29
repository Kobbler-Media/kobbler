//! Tells viewers that something they follow can be streamed, as an import tells the household
//! that something arrived.

use tracing::warn;
use uuid::Uuid;

use kobbler_acquire::notifications::in_app::{InAppNotification, notify_users, who_may_hear};
use kobbler_acquire::notifications::{notify_agents, resolve_entity};
use kobbler_core::events::LibraryEvent;
use kobbler_core::notification_types::{NotificationPayload, NotificationTrigger};
use kobbler_db::repositories::dashboard::NEW_EPISODE_WAIT_DAYS;
use kobbler_db::repositories::{Result, debrid_new_episodes, stream_ready_notices};

use crate::state::AppState;

pub async fn announce_new_episodes(state: &AppState) {
    let ready = match debrid_new_episodes::unannounced(&state.pool, NEW_EPISODE_WAIT_DAYS).await {
        Ok(ready) => ready,
        Err(e) => {
            warn!(error = %e, "could not look for new episodes to announce");
            return;
        }
    };
    for waiting in ready.chunk_by(|a, b| a.episode_id == b.episode_id) {
        let users: Vec<Uuid> = waiting.iter().map(|w| w.user_id).collect();
        announce(state, waiting[0].episode_id, &users).await;
    }
}

/// Tell these viewers, once each, that the episode or film can be streamed.
pub async fn announce(state: &AppState, entity_id: Uuid, users: &[Uuid]) {
    if let Err(e) = try_announce(state, entity_id, users).await {
        warn!(error = %e, %entity_id, "failed to announce a stream");
    }
}

async fn try_announce(state: &AppState, entity_id: Uuid, users: &[Uuid]) -> Result<()> {
    let pool = &state.pool;
    let Some(entity) = resolve_entity(pool, entity_id).await else {
        return Ok(());
    };
    let mut hearers = who_may_hear(pool, Some(entity.entity_type), Some(entity_id)).await?;
    hearers.retain(|id| users.contains(id));
    let told = stream_ready_notices::claim(pool, entity_id, &hearers).await?;
    if told.is_empty() {
        return Ok(());
    }

    let trigger = NotificationTrigger::OnImport;
    let title = "Ready to Stream".to_string();
    let message = format!("{} is ready to stream", entity.name);
    notify_users(
        pool,
        &told,
        &InAppNotification {
            trigger,
            title: title.clone(),
            message: message.clone(),
            entity_type: Some(entity.entity_type.to_string()),
            entity_id: Some(entity_id),
            entity_url: Some(entity.url.clone()),
        },
    )
    .await;
    let _ = state.library_events.send(LibraryEvent::NotificationCreated);
    notify_agents(
        pool,
        state.nats.publisher(),
        &NotificationPayload {
            trigger,
            title,
            message,
            entity_type: Some(entity.entity_type.to_string()),
            entity_id: Some(entity_id),
            entity_name: Some(entity.name),
            url: Some(entity.url),
            public_url: state.runtime_config.get().await.public_url.clone(),
            show_id: entity.show_id,
            show_name: entity.show_name,
            season_number: entity.season_number,
            show_year: entity.show_year,
            upgraded: false,
            stream_for: Some(told),
            details: entity.details,
        },
    )
    .await;
    Ok(())
}

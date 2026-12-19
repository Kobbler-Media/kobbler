//! The library activity log.

use kobbler_db::repositories::activity_log;
use sqlx::PgPool;
use uuid::Uuid;

/// Record a user-facing activity log entry.
///
/// Takes `&PgPool` instead of `&AppState` so it can be called from job handlers
/// that don't have access to AppState.
#[allow(clippy::too_many_arguments)]
pub async fn record_activity(
    pool: &PgPool,
    event_kind: &str,
    entity_type: Option<&str>,
    entity_id: Option<Uuid>,
    title: &str,
    subtitle: Option<&str>,
    image_url: Option<&str>,
    url: Option<&str>,
    user_id: Option<Uuid>,
) {
    let input = activity_log::CreateActivity {
        event_kind,
        entity_type,
        entity_id,
        title,
        subtitle,
        image_url,
        url,
        user_id,
    };
    if let Err(e) = activity_log::create(pool, &input).await {
        tracing::error!(error = %e, event_kind = %event_kind, "failed to record activity");
    }
}

/// Whoever asked for this entity over an authenticated path, if anyone did.
///
/// Scheduler- and importer-driven attempts leave `wanted_attempts.user_id` NULL, so `None`
/// genuinely means "nobody asked" rather than "we lost track".
pub async fn requester_of(pool: &PgPool, entity_id: Uuid) -> Option<Uuid> {
    kobbler_db::repositories::wanted_attempts::latest_requester(pool, entity_id)
        .await
        .unwrap_or(None)
}

/// Compute an image URL for the given entity type and ID.
pub fn entity_image_url(entity_type: &str, entity_id: Uuid) -> Option<String> {
    match entity_type {
        "book" => Some(format!("/api/v1/library/books/{entity_id}/cover")),
        "movie" => Some(format!("/api/v1/admin/movies/{entity_id}/poster")),
        "show" => Some(format!("/api/v1/admin/tv/shows/{entity_id}/poster")),
        _ => None,
    }
}

/// Record activity for an entity, resolving its name and URL automatically.
pub async fn record_activity_for_entity(
    pool: &PgPool,
    event_kind: &str,
    entity_id: Uuid,
    user_id: Option<Uuid>,
) {
    use crate::notifications::resolve_entity;

    if let Some(resolved) = resolve_entity(pool, entity_id).await {
        let image_url = entity_image_url(resolved.entity_type, entity_id);
        record_activity(
            pool,
            event_kind,
            Some(resolved.entity_type),
            Some(entity_id),
            &resolved.name,
            None,
            image_url.as_deref(),
            Some(&resolved.url),
            user_id,
        )
        .await;
    }
}

/// Format an episode label like "S01E03 - Episode Title".
pub fn format_episode_label(season: &str, episode: &str, title: Option<&str>) -> String {
    let s_num: u32 = season.parse().unwrap_or(0);
    let e_num: u32 = episode.parse().unwrap_or(0);
    let code = format!("S{s_num:02}E{e_num:02}");
    match title {
        Some(t) if !t.is_empty() => format!("{code} - {t}"),
        _ => code,
    }
}

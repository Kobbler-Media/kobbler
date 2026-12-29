//! The household inbox: every profile hears about what arrives, except that a Kids profile
//! only hears about titles it could open.

use sqlx::PgPool;
use uuid::Uuid;

use kobbler_core::notification_types::NotificationTrigger;

use kobbler_db::repositories::user_notifications;
use kobbler_db::repositories::user_notifications::CreateUserNotification;

pub struct InAppNotification {
    pub trigger: NotificationTrigger,
    pub title: String,
    pub message: String,
    pub entity_type: Option<String>,
    pub entity_id: Option<Uuid>,
    pub entity_url: Option<String>,
}

pub async fn notify_household(pool: &PgPool, notification: &InAppNotification) -> sqlx::Result<()> {
    if notification.trigger != NotificationTrigger::OnImport {
        return Ok(());
    }
    let users = who_may_hear(
        pool,
        notification.entity_type.as_deref(),
        notification.entity_id,
    )
    .await?;
    notify_users(pool, &users, notification).await;
    Ok(())
}

/// Every profile, less the Kids profiles that could not open the title.
pub async fn who_may_hear(
    pool: &PgPool,
    entity_type: Option<&str>,
    entity_id: Option<Uuid>,
) -> sqlx::Result<Vec<Uuid>> {
    let users = sqlx::query_as::<_, (Uuid, bool)>("SELECT id, is_kids FROM users")
        .fetch_all(pool)
        .await?;
    let kids_may_see = !users.iter().any(|(_, is_kids)| *is_kids)
        || kobbler_db::kids::entity_allowed(pool, entity_type, entity_id).await?;
    Ok(users
        .into_iter()
        .filter(|(_, is_kids)| !is_kids || kids_may_see)
        .map(|(id, _)| id)
        .collect())
}

pub async fn notify_users(pool: &PgPool, users: &[Uuid], notification: &InAppNotification) {
    for &user_id in users {
        if let Err(e) = user_notifications::create(
            pool,
            CreateUserNotification {
                user_id,
                title: notification.title.clone(),
                message: notification.message.clone(),
                entity_type: notification.entity_type.clone(),
                entity_id: notification.entity_id,
                entity_url: notification.entity_url.clone(),
            },
        )
        .await
        {
            tracing::warn!(error = %e, "Failed to create in-app notification");
        }
    }
}

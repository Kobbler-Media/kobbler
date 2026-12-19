//! The in-app inbox: each person clears their own notifications.

use crate::common::*;
use kobbler_db::repositories::user_notifications;
use kobbler_db::repositories::user_notifications::CreateUserNotification;
use reqwest::StatusCode;
use serde_json::Value;
use uuid::Uuid;

async fn notify(server: &TestServer, user_id: Uuid, title: &str) -> Uuid {
    user_notifications::create(
        &server.pool,
        CreateUserNotification {
            user_id,
            title: title.into(),
            message: format!("{title} is here"),
            entity_type: None,
            entity_id: None,
            entity_url: None,
        },
    )
    .await
    .unwrap()
    .id
}

async fn titles(client: &TestClient) -> Vec<String> {
    let mut titles: Vec<String> = client
        .get("/api/v1/admin/notifications/inbox")
        .await
        .json::<Value>()["notifications"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["title"].as_str().unwrap().to_string())
        .collect();
    titles.sort();
    titles
}

#[tokio::test]
async fn deleting_one_notification_touches_only_the_owners() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let admin_id = get_admin_user_id(&server).await;
    let mine = notify(&server, admin_id, "Mine").await;
    notify(&server, admin_id, "Kept").await;
    let other = create_user_client(&server, "inbox-other@test.com", "viewer").await;

    other
        .delete(&format!("/api/v1/admin/notifications/inbox/{mine}"))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    admin
        .delete(&format!("/api/v1/admin/notifications/inbox/{mine}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert_eq!(titles(&admin).await, ["Kept"]);
    admin
        .delete(&format!("/api/v1/admin/notifications/inbox/{mine}"))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn clearing_read_notifications_keeps_unread_and_other_peoples() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let admin_id = get_admin_user_id(&server).await;
    let read = notify(&server, admin_id, "Read").await;
    notify(&server, admin_id, "Unread").await;
    let other_id = create_user(&server, "inbox-read@test.com").await;
    let others = notify(&server, other_id, "Theirs").await;
    user_notifications::mark_read(&server.pool, others, other_id)
        .await
        .unwrap();
    admin
        .patch_json(
            &format!("/api/v1/admin/notifications/inbox/{read}/read"),
            &serde_json::json!({}),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);

    let resp = admin.delete("/api/v1/admin/notifications/inbox/read").await;
    resp.assert_ok();
    assert_eq!(resp.json::<Value>()["deleted"], 1);
    assert_eq!(titles(&admin).await, ["Unread"]);

    let (_, total) = user_notifications::list(&server.pool, other_id, 10, 0, false)
        .await
        .unwrap();
    assert_eq!(total, 1, "another person's read notification stays");
}

#[tokio::test]
async fn inbox_deletes_require_auth() {
    let server = TestServer::start_api_only().await;
    let client = TestClient::new(&server.api_url);
    client
        .delete("/api/v1/admin/notifications/inbox/read")
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    client
        .delete(&format!(
            "/api/v1/admin/notifications/inbox/{}",
            Uuid::new_v4()
        ))
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

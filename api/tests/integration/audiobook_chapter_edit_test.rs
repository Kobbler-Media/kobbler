use crate::common::audiobooks::*;
use crate::common::*;
use reqwest::StatusCode;
use serde_json::json;
use uuid::Uuid;

async fn book_with_chapter(server: &TestServer, title: &str) -> (Uuid, Uuid) {
    let (book, files) = seed_audiobook(server, title, &[file("a.m4b", 600.0, Audio::None)]).await;
    store(server, files[0], "embedded", &[("Opening", 0.0, 600.0)]).await;
    let chapter =
        sqlx::query_scalar("SELECT id FROM audiobook_chapters WHERE audiobook_file_id = $1")
            .bind(files[0])
            .fetch_one(&server.pool)
            .await
            .unwrap();
    (book, chapter)
}

async fn chapter_title(server: &TestServer, chapter: Uuid) -> Option<String> {
    sqlx::query_scalar("SELECT title FROM audiobook_chapters WHERE id = $1")
        .bind(chapter)
        .fetch_optional(&server.pool)
        .await
        .unwrap()
}

fn renamed() -> serde_json::Value {
    json!({ "title": "Renamed", "start_seconds": 0.0, "end_seconds": 600.0 })
}

#[tokio::test]
async fn a_chapter_is_edited_only_through_its_own_book() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let (book, chapter) = book_with_chapter(&server, "Mine").await;
    let (other, _) = book_with_chapter(&server, "Other").await;

    admin
        .patch_json(
            &format!("/api/v1/admin/books/{other}/chapters/{chapter}"),
            &renamed(),
        )
        .await
        .assert_status(StatusCode::NOT_FOUND);
    admin
        .delete(&format!("/api/v1/admin/books/{other}/chapters/{chapter}"))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    assert_eq!(
        chapter_title(&server, chapter).await.as_deref(),
        Some("Opening")
    );

    admin
        .patch_json(
            &format!("/api/v1/admin/books/{book}/chapters/{chapter}"),
            &renamed(),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert_eq!(
        chapter_title(&server, chapter).await.as_deref(),
        Some("Renamed")
    );

    admin
        .delete(&format!("/api/v1/admin/books/{book}/chapters/{chapter}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert_eq!(chapter_title(&server, chapter).await, None);
}

#[tokio::test]
async fn editing_a_missing_chapter_is_not_found() {
    let server = TestServer::start_api_only().await;
    let (book, _) = book_with_chapter(&server, "Mine").await;

    server
        .admin_client()
        .patch_json(
            &format!("/api/v1/admin/books/{book}/chapters/{}", Uuid::new_v4()),
            &renamed(),
        )
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn viewers_cannot_edit_chapters() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    let (book, chapter) = book_with_chapter(&server, "Mine").await;

    viewer
        .patch_json(
            &format!("/api/v1/admin/books/{book}/chapters/{chapter}"),
            &renamed(),
        )
        .await
        .assert_status(StatusCode::FORBIDDEN);
    assert_eq!(
        chapter_title(&server, chapter).await.as_deref(),
        Some("Opening")
    );
}

//! Books sent in (uploads, Calibre, downloads, full-cast renders) wait for a decision
//! whether or not the server has a books folder, and every count of them agrees.

use crate::common::*;
use serde_json::{Value, json};
use std::path::PathBuf;
use tempfile::TempDir;
use uuid::Uuid;

async fn sent_in(server: &TestServer, path: &str, status: &str) -> Uuid {
    let name = path.rsplit('/').next().unwrap();
    let format = name.rsplit('.').next().unwrap().to_uppercase();
    let item = add_queue_item(server, path, name, &format).await;
    sqlx::query("UPDATE books SET ingest_status = $2 WHERE id = $1")
        .bind(item)
        .bind(status)
        .execute(&server.pool)
        .await
        .unwrap();
    item
}

async fn stats(client: &TestClient) -> Value {
    client.get("/api/v1/library/stats").await.json()
}

#[tokio::test]
async fn the_to_sort_count_is_the_number_of_waiting_rows() {
    let server = TestServer::start_api_only().await;
    for (path, status) in [
        ("/in/A.epub", "pending"),
        ("/in/A.mobi", "pending"),
        ("/in/E.epub", "pending"),
        ("/in/E.azw3", "pending"),
        ("/in/B.epub", "error"),
        ("/in/D.epub", "rejected"),
        ("/in/X.epub", "extracting"),
    ] {
        sent_in(&server, path, status).await;
    }
    let failed = sent_in(&server, "/in/C.epub", "error").await;
    let retried = sent_in(&server, "/in/C.epub", "pending").await;
    sqlx::query("UPDATE books SET created_at = now() - interval '1 hour' WHERE id = $1")
        .bind(retried)
        .execute(&server.pool)
        .await
        .unwrap();

    let client = create_user_client(&server, "c@wait.test", "contributor").await;
    let list: Value = client
        .get("/api/v1/admin/ingest-queue?status=waiting&limit=500")
        .await
        .json();
    let groups = list["groups"].as_array().unwrap();

    assert_eq!(list["total_groups"], 4, "{list}");
    assert_eq!(groups.len(), 4);
    assert_eq!(stats(&client).await["ingest_pending"], 4);
    let c = groups
        .iter()
        .find(|g| g["group_key"].as_str().unwrap().ends_with("|C"))
        .unwrap();
    assert_eq!(
        c["primary_item_id"],
        json!(retried),
        "the row acts on the copy that can still be added, not the failed one ({failed})"
    );
}

#[tokio::test]
async fn approving_without_a_books_folder_keeps_the_book_in_kobblers_storage() {
    let server = TestServer::start_api_only().await;
    let watch = TempDir::new().unwrap();
    let src = watch.path().join("upload.epub");
    std::fs::write(
        &src,
        crate::common::epub::epub_with(&[crate::common::epub::chapter_xhtml("One", &["Hi."])]),
    )
    .unwrap();
    let item = sent_in(&server, src.to_str().unwrap(), "pending").await;
    let client = create_user_client(&server, "c@keep.test", "contributor").await;

    client
        .post_json(
            &format!("/api/v1/admin/ingest-queue/{item}/approve"),
            &json!({}),
        )
        .await
        .assert_ok();

    let files: Vec<String> =
        sqlx::query_scalar("SELECT file_path FROM book_files WHERE book_id = $1")
            .bind(item)
            .fetch_all(&server.pool)
            .await
            .unwrap();
    let home = PathBuf::from(server.storage_root())
        .join("books")
        .join(item.to_string());
    assert!(!files.is_empty());
    for f in &files {
        assert!(PathBuf::from(f).starts_with(&home), "{f} is under {home:?}");
        assert!(PathBuf::from(f).exists());
    }
    assert_eq!(stats(&client).await["ingest_pending"], 0);
}

#[tokio::test]
async fn a_book_that_could_not_be_read_can_still_be_rejected() {
    let server = TestServer::start_api_only().await;
    let failed = sent_in(&server, "/in/broken.epub", "error").await;
    let waiting = sent_in(&server, "/in/fine.epub", "pending").await;
    let client = create_user_client(&server, "c@reject.test", "contributor").await;

    let resp: Value = client
        .post_json(
            "/api/v1/admin/ingest-queue/batch-reject",
            &json!({ "ids": [failed, waiting] }),
        )
        .await
        .json();

    assert_eq!(resp["rejected_count"], 2, "{resp}");
    assert_eq!(stats(&client).await["ingest_pending"], 0);
}

//! Approving a pushed-in book files it into the media folder for its kind,
//! named by that folder's template, without overwriting what is already there.

use crate::common::audiobooks::{Audio, write_audio};
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use tempfile::TempDir;
use uuid::Uuid;

async fn root(server: &TestServer, media_type: &str) -> TempDir {
    let dir = TempDir::new().unwrap();
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/media-roots",
            &json!({"path": dir.path().to_string_lossy(), "name": media_type, "media_type": media_type, "is_default": true}),
        )
        .await
        .assert_status(StatusCode::CREATED);
    dir
}

async fn queue(server: &TestServer, path: &Path, format: &str, title: &str, author: &str) -> Uuid {
    let name = path.file_name().unwrap().to_str().unwrap();
    let item = add_queue_item(server, path.to_str().unwrap(), name, format).await;
    sqlx::query("UPDATE books SET title = $2 WHERE id = $1")
        .bind(item)
        .bind(title)
        .execute(&server.pool)
        .await
        .unwrap();
    sqlx::query("UPDATE book_ingest_source SET pending_authors = $2 WHERE book_id = $1")
        .bind(item)
        .bind(json!([{ "name": author }]))
        .execute(&server.pool)
        .await
        .unwrap();
    item
}

async fn approve(server: &TestServer, item: Uuid) -> Uuid {
    let resp = server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/ingest-queue/{item}/approve"),
            &json!({}),
        )
        .await;
    resp.assert_ok();
    resp.json::<Value>()["book_id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap()
}

async fn paths(server: &TestServer, table: &str, book_id: Uuid) -> Vec<PathBuf> {
    sqlx::query_scalar::<_, String>(sqlx::AssertSqlSafe(format!(
        "SELECT file_path FROM {table} WHERE book_id = $1 ORDER BY file_path"
    )))
    .bind(book_id)
    .fetch_all(&server.pool)
    .await
    .unwrap()
    .into_iter()
    .map(PathBuf::from)
    .collect()
}

async fn in_inbox_root(server: &TestServer, path: &Path) -> String {
    sqlx::query_scalar(
        "SELECT r.media_type FROM media_root_files f JOIN media_roots r ON r.id = f.media_root_id
         WHERE f.file_path = $1 AND f.match_status = 'added'",
    )
    .bind(path.to_string_lossy().to_string())
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

#[tokio::test]
async fn an_approved_audiobook_lands_in_the_audiobooks_folder() {
    let server = TestServer::start_api_only().await;
    let books = root(&server, "book").await;
    let audio = root(&server, "audiobook").await;
    let watch = TempDir::new().unwrap();
    let src = watch.path().join("hail-mary.m4b");
    write_audio(&src, &Audio::Tone(2.0), &[]);
    let item = queue(&server, &src, "M4B", "Project Hail Mary", "Andy Weir").await;

    let book_id = approve(&server, item).await;

    let files = paths(&server, "audiobook_files", book_id).await;
    assert_eq!(files.len(), 1);
    assert!(
        files[0].starts_with(audio.path()),
        "{files:?} is under the audiobooks folder"
    );
    assert!(!files[0].starts_with(books.path()));
    assert!(files[0].exists());
    assert_eq!(in_inbox_root(&server, &files[0]).await, "audiobook");
    assert!(src.exists(), "the pushed-in original is copied, not moved");
}

#[tokio::test]
async fn an_approved_ebook_is_named_by_the_books_folder_template() {
    let server = TestServer::start_api_only().await;
    let books = root(&server, "book").await;
    let watch = TempDir::new().unwrap();
    let src = watch.path().join("upload-123.epub");
    std::fs::write(
        &src,
        crate::common::epub::epub_with(&[crate::common::epub::chapter_xhtml("One", &["Hi."])]),
    )
    .unwrap();
    let item = queue(&server, &src, "EPUB", "The Martian", "Andy Weir").await;

    let book_id = approve(&server, item).await;

    let files = paths(&server, "book_files", book_id).await;
    assert_eq!(files.len(), 2, "{files:?}");
    for f in &files {
        assert!(f.starts_with(books.path()), "{f:?}");
        assert!(
            f.to_string_lossy().contains("Andy Weir"),
            "{f:?} follows the template"
        );
        assert!(f.exists());
    }
    assert_eq!(
        in_inbox_root(
            &server,
            files
                .iter()
                .find(|f| f.to_string_lossy().ends_with(".kepub.epub"))
                .unwrap()
        )
        .await,
        "book"
    );
}

#[tokio::test]
async fn approving_a_second_copy_never_overwrites_the_first() {
    let server = TestServer::start_api_only().await;
    root(&server, "book").await;
    let audio = root(&server, "audiobook").await;
    let watch = TempDir::new().unwrap();

    let mut placed = Vec::new();
    for (i, secs) in [2.0, 3.0].into_iter().enumerate() {
        let dir = watch.path().join(format!("drop{i}"));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("book.m4b");
        write_audio(&src, &Audio::Tone(secs), &[]);
        let item = queue(&server, &src, "M4B", "Same Title", "Same Author").await;
        let book_id = approve(&server, item).await;
        placed.extend(paths(&server, "audiobook_files", book_id).await);
    }

    assert_eq!(placed.len(), 2);
    assert_ne!(placed[0], placed[1], "the second copy gets its own name");
    for p in &placed {
        assert!(p.starts_with(audio.path()));
        assert!(p.exists());
    }
    let sizes: Vec<u64> = placed
        .iter()
        .map(|p| std::fs::metadata(p).unwrap().len())
        .collect();
    assert_ne!(
        sizes[0], sizes[1],
        "the first file still holds the first recording"
    );
}

#[tokio::test]
async fn approve_stays_contributor_only() {
    let server = TestServer::start_api_only().await;
    let watch = TempDir::new().unwrap();
    let src = watch.path().join("x.m4b");
    write_audio(&src, &Audio::Tone(1.0), &[]);
    let item = queue(&server, &src, "M4B", "X", "Y").await;
    let path = format!("/api/v1/admin/ingest-queue/{item}/approve");
    create_user_client(&server, "v@place.test", "viewer")
        .await
        .post_json(&path, &json!({}))
        .await
        .assert_status(StatusCode::FORBIDDEN);
    server
        .api_client()
        .post_json(&path, &json!({}))
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

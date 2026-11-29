use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use time::OffsetDateTime;
use uuid::Uuid;

const URL: &str = "/api/v1/admin/library/bulk-delete";

async fn bulk_delete(
    server: &TestServer,
    kind: LibraryKind,
    ids: &[Uuid],
    delete_files: bool,
) -> Value {
    let resp = server
        .admin_client()
        .post_json(
            URL,
            &json!({ "kind": kind.wire(), "ids": ids, "delete_files": delete_files }),
        )
        .await;
    resp.assert_ok();
    resp.json()
}

async fn scan_status(server: &TestServer, path: &Path) -> Option<String> {
    sqlx::query_scalar("SELECT match_status FROM media_root_files WHERE file_path = $1")
        .bind(path.to_string_lossy().to_string())
        .fetch_optional(&server.pool)
        .await
        .unwrap()
}

async fn file_rows(server: &TestServer) -> i64 {
    sqlx::query_scalar(
        "SELECT (SELECT COUNT(*) FROM movie_files) + (SELECT COUNT(*) FROM tv_episode_files)
              + (SELECT COUNT(*) FROM book_files) + (SELECT COUNT(*) FROM audiobook_files)",
    )
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

#[tokio::test]
async fn deleting_with_files_removes_them_from_disk_and_spares_the_rest() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let now = OffsetDateTime::now_utc();
        let (a, b, keep) = (
            kind.create(&server, "A").await,
            kind.create(&server, "B").await,
            kind.create(&server, "Keep").await,
        );
        let file_a = kind.add_file(&server, a, "a.mkv", 100, now).await;
        let file_b = kind.add_file(&server, b, "b.mkv", 100, now).await;
        let file_keep = kind.add_file(&server, keep, "keep.mkv", 100, now).await;

        let body = bulk_delete(&server, kind, &[a, b, Uuid::now_v7()], true).await;

        assert_eq!(body["deleted"], 2, "{kind:?}");
        assert_eq!(body["files_deleted"], 2, "{kind:?}");
        // Measured on disk: each file holds its own five-byte name.
        assert_eq!(body["bytes_freed"], 10, "{kind:?}");
        assert_eq!(body["failed"], json!([]), "{kind:?}");
        assert!(!file_a.exists() && !file_b.exists(), "{kind:?}");
        assert!(file_keep.exists(), "{kind:?}");
        assert!(!kind.exists(&server, a).await && !kind.exists(&server, b).await);
        assert!(kind.exists(&server, keep).await, "{kind:?}");
        assert_eq!(file_rows(&server).await, 1, "{kind:?}");
        assert_eq!(scan_status(&server, &file_a).await, None, "{kind:?}");
    }
}

#[tokio::test]
async fn keeping_the_files_leaves_them_on_disk_and_out_of_the_next_scan() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let id = kind.create(&server, "A").await;
        let file = kind
            .add_file(&server, id, "a.mkv", 100, OffsetDateTime::now_utc())
            .await;

        let body = bulk_delete(&server, kind, &[id], false).await;

        assert_eq!(body["deleted"], 1, "{kind:?}");
        assert_eq!(body["files_deleted"], 0, "{kind:?}");
        assert!(file.exists(), "{kind:?}");
        assert!(!kind.exists(&server, id).await, "{kind:?}");
        assert_eq!(file_rows(&server).await, 0, "{kind:?}");
        assert_eq!(
            scan_status(&server, &file).await.as_deref(),
            Some("ignored"),
            "{kind:?}"
        );
    }
}

#[tokio::test]
async fn a_title_whose_file_will_not_delete_stays_and_is_reported() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let now = OffsetDateTime::now_utc();
        let stuck = kind.create(&server, "Stuck").await;
        let locked = media_dir(&server).join("locked");
        std::fs::create_dir_all(&locked).unwrap();
        kind.add_file(&server, stuck, "gone.mkv", 100, now).await;
        let file = kind
            .add_file(&server, stuck, "locked/held.mkv", 100, now)
            .await;
        std::fs::set_permissions(&locked, std::fs::Permissions::from_mode(0o555)).unwrap();

        let body = bulk_delete(&server, kind, &[stuck], true).await;
        std::fs::set_permissions(&locked, std::fs::Permissions::from_mode(0o755)).unwrap();

        assert_eq!(body["deleted"], 0, "{kind:?}");
        assert_eq!(body["failed"][0]["title"], "Stuck", "{kind:?}");
        assert!(file.exists(), "{kind:?}");
        assert!(kind.exists(&server, stuck).await, "{kind:?}");
        assert_eq!(
            file_rows(&server).await,
            1,
            "{kind:?}: only the held file is left"
        );
        assert_eq!(
            scan_status(&server, &file).await.as_deref(),
            Some("added"),
            "{kind:?}"
        );
    }
}

#[tokio::test]
async fn a_file_another_show_still_uses_is_spared() {
    let server = TestServer::start_api_only().await;
    let kind = LibraryKind::Show;
    let gone = kind.create(&server, "Gone").await;
    let other = kind.create(&server, "Crossover").await;
    let file = kind
        .add_file(&server, gone, "x.mkv", 100, OffsetDateTime::now_utc())
        .await;
    let episode = add_episode(&server, other).await;
    sqlx::query(
        "INSERT INTO tv_episode_file_episodes (episode_file_id, episode_id)
         SELECT id, $1 FROM tv_episode_files",
    )
    .bind(episode)
    .execute(&server.pool)
    .await
    .unwrap();

    let body = bulk_delete(&server, kind, &[gone], true).await;

    assert_eq!(body["deleted"], 1);
    assert!(file.exists());
    assert_eq!(file_rows(&server).await, 1);
    assert_eq!(scan_status(&server, &file).await.as_deref(), Some("added"));
}

#[tokio::test]
async fn a_file_another_book_still_uses_is_spared() {
    for delete_files in [true, false] {
        let server = TestServer::start_api_only().await;
        let kind = LibraryKind::Book;
        let gone = kind.create(&server, "Gone").await;
        let other = kind.create(&server, "Omnibus").await;
        let file = kind
            .add_file(&server, gone, "o.epub", 100, OffsetDateTime::now_utc())
            .await;
        sqlx::query(
            "INSERT INTO audiobook_files (book_id, file_path, source_path, format, file_index)
             VALUES ($1, '/elsewhere.m4b', $2, 'm4b', 0)",
        )
        .bind(other)
        .bind(file.to_string_lossy().to_string())
        .execute(&server.pool)
        .await
        .unwrap();

        let body = bulk_delete(&server, kind, &[gone], delete_files).await;

        assert_eq!(body["deleted"], 1, "{delete_files}");
        assert!(file.exists(), "{delete_files}");
        assert!(!kind.exists(&server, gone).await, "{delete_files}");
        assert_eq!(
            scan_status(&server, &file).await.as_deref(),
            Some("added"),
            "{delete_files}"
        );
    }
}

// Every file of an unmounted share reads as already gone.
#[tokio::test]
async fn nothing_is_deleted_while_its_storage_is_offline() {
    for kind in LIBRARY_KINDS {
        for leaves_mount_point in [true, false] {
            let server = TestServer::start_api_only().await;
            let id = kind.create(&server, "A").await;
            let file = kind
                .add_file(&server, id, "a.mkv", 100, OffsetDateTime::now_utc())
                .await;
            let root = media_dir(&server);
            let away = root.with_file_name("unmounted");
            std::fs::rename(&root, &away).unwrap();
            if leaves_mount_point {
                std::fs::create_dir(&root).unwrap();
            }

            let body = bulk_delete(&server, kind, &[id], true).await;

            assert_eq!(body["deleted"], 0, "{kind:?}");
            assert_eq!(body["failed"][0]["title"], "A", "{kind:?}");
            assert!(kind.exists(&server, id).await, "{kind:?}");
            assert_eq!(file_rows(&server).await, 1, "{kind:?}");
            assert_eq!(
                scan_status(&server, &file).await.as_deref(),
                Some("added"),
                "{kind:?}"
            );
        }
    }
}

#[tokio::test]
async fn a_file_already_gone_from_mounted_storage_does_not_hold_its_title_back() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let now = OffsetDateTime::now_utc();
        let id = kind.create(&server, "A").await;
        let file = kind.add_file(&server, id, "a.mkv", 100, now).await;
        std::fs::write(media_dir(&server).join("other.mkv"), "x").unwrap();
        std::fs::remove_file(&file).unwrap();

        let body = bulk_delete(&server, kind, &[id], true).await;

        assert_eq!(body["deleted"], 1, "{kind:?}");
        assert_eq!(body["bytes_freed"], 0, "{kind:?}");
        assert!(!kind.exists(&server, id).await, "{kind:?}");
    }
}

// A proxy timeout or a closed tab drops the request, which must not leave a title whose
// files are gone.
#[tokio::test]
async fn a_dropped_request_still_finishes_the_title_it_was_on() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let id = kind.create(&server, "A").await;
        let file = kind
            .add_file(&server, id, "a.mkv", 100, OffsetDateTime::now_utc())
            .await;
        let mut held = server.pool.begin().await.unwrap();
        sqlx::query("LOCK TABLE movies, tv_shows, books IN SHARE ROW EXCLUSIVE MODE")
            .execute(&mut *held)
            .await
            .unwrap();

        let client = server.admin_client();
        let body = json!({ "kind": kind.wire(), "ids": [id], "delete_files": true });
        let request = tokio::time::timeout(
            std::time::Duration::from_millis(1500),
            client.post_json(URL, &body),
        );
        assert!(request.await.is_err(), "{kind:?}: held by the lock");
        assert!(!file.exists(), "{kind:?}");
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        held.rollback().await.unwrap();

        for _ in 0..50 {
            if !kind.exists(&server, id).await {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert!(!kind.exists(&server, id).await, "{kind:?}");
    }
}

// The orphan sweep deletes books/{id} once the book is gone, so "keep" cannot be honoured.
#[tokio::test]
async fn a_book_kobbler_stores_itself_cannot_be_removed_without_its_file() {
    let server = TestServer::start_api_only().await;
    let book = LibraryKind::Book.create(&server, "Uploaded").await;
    let dir = Path::new(&server.storage_root())
        .join("books")
        .join(book.to_string());
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("u.epub");
    std::fs::write(&file, "x").unwrap();
    sqlx::query(
        "INSERT INTO book_files (id, book_id, format, size_bytes, file_path, added_at)
         VALUES ($1, $2, 'EPUB', 1, $3, NOW())",
    )
    .bind(Uuid::now_v7())
    .bind(book)
    .bind(file.to_string_lossy().to_string())
    .execute(&server.pool)
    .await
    .unwrap();

    let body = bulk_delete(&server, LibraryKind::Book, &[book], false).await;
    assert_eq!(body["deleted"], 0);
    assert_eq!(body["failed"][0]["title"], "Uploaded");
    assert!(file.exists() && LibraryKind::Book.exists(&server, book).await);

    let body = bulk_delete(&server, LibraryKind::Book, &[book], true).await;
    assert_eq!(body["deleted"], 1);
    assert!(!file.exists());
}

/// A file at `path` under the media dir, in folders made for it.
async fn add_nested(server: &TestServer, kind: LibraryKind, id: Uuid, path: &str) {
    let full = media_dir(server).join(path);
    std::fs::create_dir_all(full.parent().unwrap()).unwrap();
    kind.add_file(server, id, path, 100, OffsetDateTime::now_utc())
        .await;
}

fn leave(server: &TestServer, path: &str) {
    let full = media_dir(server).join(path);
    std::fs::create_dir_all(full.parent().unwrap()).unwrap();
    std::fs::write(full, "leftover").unwrap();
}

fn own_folder(kind: LibraryKind) -> &'static str {
    match kind {
        LibraryKind::Movie => "Group/Mine (2020)/mine.mkv",
        LibraryKind::Show | LibraryKind::League => "Group/Mine/Season 01/mine.mkv",
        LibraryKind::Book => "Group/Mine/CD1/mine.mp3",
    }
}

fn title_folder(kind: LibraryKind) -> &'static str {
    match kind {
        LibraryKind::Movie => "Group/Mine (2020)",
        _ => "Group/Mine",
    }
}

#[tokio::test]
async fn a_titles_folder_goes_with_its_files_and_only_then() {
    for kind in LIBRARY_KINDS {
        for delete_files in [true, false] {
            let server = TestServer::start_api_only().await;
            let id = kind.create(&server, "Mine").await;
            add_nested(&server, kind, id, own_folder(kind)).await;
            let folder = title_folder(kind);
            leave(&server, &format!("{folder}/poster.jpg"));
            leave(&server, &format!("{folder}/Extras/cut.srt"));
            leave(&server, "other.txt");

            let body = bulk_delete(&server, kind, &[id], delete_files).await;

            let media = media_dir(&server);
            assert_eq!(body["deleted"], 1, "{kind:?}");
            assert_eq!(media.join(folder).exists(), !delete_files, "{kind:?}");
            assert_eq!(media.join("Group").exists(), !delete_files, "{kind:?}");
            assert!(media.join("other.txt").exists(), "{kind:?}");
            if delete_files {
                assert_eq!(body["files_deleted"], 1, "{kind:?}");
                let expected = own_folder(kind).len() + 2 * "leftover".len();
                assert_eq!(body["bytes_freed"], expected, "{kind:?}");
            }
        }
    }
}

#[tokio::test]
async fn a_folder_holding_anything_else_of_the_librarys_is_left() {
    for kind in LIBRARY_KINDS {
        for status in [Some("review"), Some("unmatched"), Some("pending"), None] {
            let server = TestServer::start_api_only().await;
            let id = kind.create(&server, "Mine").await;
            let other = kind.create(&server, "Other").await;
            add_nested(&server, kind, id, own_folder(kind)).await;
            let theirs = format!("{}/theirs.mkv", title_folder(kind));
            add_nested(&server, kind, other, &theirs).await;
            if let Some(status) = status {
                // Known to the scanner alone.
                sqlx::query("DELETE FROM movie_files WHERE movie_id = $1")
                    .bind(other)
                    .execute(&server.pool)
                    .await
                    .unwrap();
                for table in ["tv_episode_files", "book_files"] {
                    sqlx::query(sqlx::AssertSqlSafe(format!(
                        "DELETE FROM {table} WHERE file_path LIKE '%theirs.mkv'"
                    )))
                    .execute(&server.pool)
                    .await
                    .unwrap();
                }
                sqlx::query(
                    "UPDATE media_root_files SET match_status = $1
                     WHERE file_path LIKE '%theirs.mkv'",
                )
                .bind(status)
                .execute(&server.pool)
                .await
                .unwrap();
            }

            let body = bulk_delete(&server, kind, &[id], true).await;

            let media = media_dir(&server);
            assert_eq!(body["deleted"], 1, "{kind:?} {status:?}");
            assert!(media.join(&theirs).exists(), "{kind:?} {status:?}");
            assert!(!media.join(own_folder(kind)).exists(), "{kind:?}");
        }
    }
}

// Ebooks often sit directly in an author's folder, where a new one may not be scanned yet.
#[tokio::test]
async fn a_folder_with_an_unscanned_book_is_left() {
    let server = TestServer::start_api_only().await;
    let kind = LibraryKind::Book;
    let id = kind.create(&server, "Mine").await;
    add_nested(&server, kind, id, "Author/mine.epub").await;
    leave(&server, "Author/new.epub");

    bulk_delete(&server, kind, &[id], true).await;

    assert!(media_dir(&server).join("Author/new.epub").exists());
    assert!(!media_dir(&server).join("Author/mine.epub").exists());
}

#[tokio::test]
async fn a_media_root_inside_the_folder_keeps_it() {
    let server = TestServer::start_api_only().await;
    let kind = LibraryKind::Movie;
    let id = kind.create(&server, "Mine").await;
    add_nested(&server, kind, id, "Mine/mine.mkv").await;
    leave(&server, "Mine/Nested/x.txt");
    let nested = media_dir(&server).join("Mine/Nested");
    sqlx::query("INSERT INTO media_roots (id, path, media_type) VALUES ($1, $2, 'tv')")
        .bind(Uuid::now_v7())
        .bind(nested.to_string_lossy().to_string())
        .execute(&server.pool)
        .await
        .unwrap();

    bulk_delete(&server, kind, &[id], true).await;

    assert!(nested.join("x.txt").exists());
}

#[tokio::test]
async fn single_deletes_follow_the_same_rules() {
    for (kind, removes_file) in [
        (LibraryKind::Movie, true),
        (LibraryKind::Show, true),
        (LibraryKind::League, false),
        (LibraryKind::Book, false),
    ] {
        let server = TestServer::start_api_only().await;
        let id = kind.create(&server, "One").await;
        let file = kind
            .add_file(&server, id, "a.mkv", 100, OffsetDateTime::now_utc())
            .await;
        server
            .admin_client()
            .delete(&format!("{}/{id}", kind.path()))
            .await
            .assert_status(StatusCode::NO_CONTENT);
        assert_eq!(file.exists(), !removes_file, "{kind:?}");
        assert_eq!(file_rows(&server).await, 0, "{kind:?}");
        assert_eq!(
            scan_status(&server, &file).await.as_deref(),
            (!removes_file).then_some("ignored"),
            "{kind:?}"
        );
    }
}

#[tokio::test]
async fn bad_requests_and_viewers_are_refused() {
    let server = TestServer::start_api_only().await;
    let id = LibraryKind::Movie.create(&server, "Safe").await;
    let admin = server.admin_client();
    let too_many: Vec<Uuid> = (0..101).map(|_| Uuid::now_v7()).collect();
    for ids in [vec![], too_many] {
        admin
            .post_json(
                URL,
                &json!({ "kind": "movie", "ids": ids, "delete_files": false }),
            )
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    viewer
        .post_json(
            URL,
            &json!({ "kind": "movie", "ids": [id], "delete_files": true }),
        )
        .await
        .assert_status(StatusCode::FORBIDDEN);
    assert!(LibraryKind::Movie.exists(&server, id).await);
}

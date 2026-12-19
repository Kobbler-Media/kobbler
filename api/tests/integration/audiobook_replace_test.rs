//! Replacing an audiobook takes the whole release, every track of the book:
//! that is the unit Kobload downloaded, rejects and searches for again.

use crate::common::audiobooks::*;
use crate::common::*;
use kobbler_jobs::handlers::book_want::BookWantHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::path::PathBuf;
use uuid::Uuid;

const RELEASE: &str = "Brandon Sanderson - Elantris (Unabridged) [M4B]";

struct Rig {
    server: TestServer,
    book: Uuid,
    tracks: Vec<Uuid>,
    paths: Vec<PathBuf>,
}

async fn rig(want_format: &str) -> Rig {
    let server = TestServer::start_api_only().await;
    configure_kobload(&server).await;
    let (book, tracks) = seed_audiobook(
        &server,
        "Elantris",
        &[
            file("01.mp3", 600.0, Audio::None),
            file("02.mp3", 600.0, Audio::None),
            file("03.mp3", 300.0, Audio::None),
        ],
    )
    .await;
    let paths = track_paths(&server, &tracks).await;
    for path in &paths {
        std::fs::write(path, b"audio").unwrap();
    }
    // Only the track an import went through carries the release; the others
    // came in beside it.
    sqlx::query("UPDATE audiobook_files SET source_metadata = $2 WHERE id = $1")
        .bind(tracks[0])
        .bind(json!({ "release_title": RELEASE, "info_hash": "abc123", "download_id": Uuid::now_v7() }))
        .execute(&server.pool)
        .await
        .unwrap();
    sqlx::query("UPDATE books SET want_status = 'none', want_format = $2 WHERE id = $1")
        .bind(book)
        .bind(want_format)
        .execute(&server.pool)
        .await
        .unwrap();
    Rig {
        server,
        book,
        tracks,
        paths,
    }
}

async fn track_paths(server: &TestServer, tracks: &[Uuid]) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    for id in tracks {
        let path: String =
            sqlx::query_scalar("SELECT file_path FROM audiobook_files WHERE id = $1")
                .bind(id)
                .fetch_one(&server.pool)
                .await
                .unwrap();
        paths.push(PathBuf::from(path));
    }
    paths
}

async fn replace(server: &TestServer, book: Uuid, file: Uuid) -> TestResponse {
    server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/library/audiobook/{book}/replace"),
            &json!({ "file_id": file, "reason": "bad rip" }),
        )
        .await
}

/// Runs the queued `book_want` and returns what it sent Kobload for this book.
async fn wants_sent(server: &TestServer, book: Uuid, tip: u64) -> Vec<Value> {
    let handler = BookWantHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.nats_publisher.clone(),
        server.library_events.clone(),
    );
    server.process_pending_jobs(&handler).await;
    kobload_jobs_of_type_since(server, tip, "want_request")
        .await
        .into_iter()
        .filter(|w| {
            w["source_id"]
                .as_str()
                .is_some_and(|id| id.starts_with(&book.to_string()))
        })
        .collect()
}

async fn count(server: &TestServer, sql: &str, id: Uuid) -> i64 {
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql.to_string()))
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn book_state(server: &TestServer, book: Uuid) -> (String, String, Value) {
    sqlx::query_as("SELECT want_status, want_format, rejected_releases FROM books WHERE id = $1")
        .bind(book)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn replacing_one_track_replaces_the_whole_release() {
    let Rig {
        server,
        book,
        tracks,
        paths,
    } = rig("audiobook").await;
    store(
        &server,
        tracks[1],
        "embedded",
        &[("One", 0.0, 300.0), ("Two", 300.0, 600.0)],
    )
    .await;
    add_transcript(&server, tracks[0], &[(0.0, "hello")]).await;
    let tip = stream_tip(&server).await;

    replace(&server, book, tracks[1]).await.assert_ok();

    assert_eq!(
        count(
            &server,
            "SELECT COUNT(*) FROM audiobook_files WHERE book_id = $1",
            book
        )
        .await,
        0
    );
    for path in &paths {
        assert!(
            !path.exists(),
            "{} should be gone from disk",
            path.display()
        );
    }
    let chapters = count(
        &server,
        "SELECT COUNT(*) FROM audiobook_chapters WHERE audiobook_file_id = $1",
        tracks[1],
    )
    .await;
    assert_eq!(chapters, 0);
    let transcript = count(
        &server,
        "SELECT COUNT(*) FROM audiobook_transcripts WHERE audiobook_file_id = $1",
        tracks[0],
    )
    .await;
    assert_eq!(transcript, 0);

    let (status, format, rejected) = book_state(&server, book).await;
    assert_eq!(status, "wanted");
    assert_eq!(format, "audiobook");
    assert_eq!(
        rejected,
        json!([{ "release_title": RELEASE, "info_hash": "abc123", "reason": "bad rip" }])
    );

    let sent = wants_sent(&server, book, tip).await;
    assert_eq!(sent.len(), 1, "one audiobook want: {sent:?}");
    let want = &sent[0];
    assert_eq!(want["source_id"], json!(book.to_string()));
    assert_eq!(want["media_type"], json!("audiobook"));
    assert_eq!(want["manual"], json!(true), "{want}");
    assert_eq!(
        want["excluded_releases"],
        json!([{ "release_title": RELEASE, "info_hash": "abc123" }])
    );
}

/// Track ids die with the release, so a listener's place is kept as time into
/// the book and lands in whichever track of the new release holds it.
#[tokio::test]
async fn a_listeners_place_survives_into_the_new_release() {
    let Rig {
        server,
        book,
        tracks,
        ..
    } = rig("audiobook").await;
    let admin = server.admin_client();
    let position = format!("/api/v1/admin/books/{book}/audio-position");
    admin
        .put_json(
            &position,
            &json!({ "file_id": tracks[1], "position_seconds": 30.0, "progress_percent": 40.0 }),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let bookmarks = format!("/api/v1/admin/books/{book}/bookmarks");
    admin
        .post_json(
            &bookmarks,
            &json!({ "file_id": tracks[2], "position_seconds": 10.0, "note": "here" }),
        )
        .await
        .assert_status(StatusCode::CREATED);

    replace(&server, book, tracks[0]).await.assert_ok();

    let saved: Value = admin.get(&position).await.json();
    assert_eq!(saved["file_id"], Value::Null);
    assert_eq!(saved["position_seconds"], json!(630.0));
    assert_eq!(saved["progress_percent"], json!(40.0));
    let marks: Value = admin.get(&bookmarks).await.json();
    assert_eq!(marks[0]["audiobook_file_id"], Value::Null);
    assert_eq!(marks[0]["position_seconds"], json!(1210.0));

    let new = seed_files(
        &server,
        book,
        &[
            file("part1.m4b", 500.0, Audio::None),
            file("part2.m4b", 500.0, Audio::None),
        ],
    )
    .await;
    let resumed: Value = admin.get(&position).await.json();
    assert_eq!(resumed["file_id"], json!(new[1].to_string()));
    assert_eq!(resumed["position_seconds"], json!(130.0));
}

/// A book can hold its ebook too. That stays, and the want covers only the
/// audio, which the book still has to be searched for although it is owned.
#[tokio::test]
async fn the_books_ebook_stays_and_only_the_audio_is_wanted() {
    let Rig {
        server,
        book,
        tracks,
        ..
    } = rig("ebook").await;
    let epub = PathBuf::from(server.storage_root()).join("Elantris.epub");
    std::fs::write(&epub, b"epub").unwrap();
    sqlx::query(
        "INSERT INTO book_files (id, book_id, format, file_path, size_bytes, available) VALUES ($1, $2, 'EPUB', $3, 4, TRUE)",
    )
    .bind(Uuid::now_v7())
    .bind(book)
    .bind(epub.to_string_lossy().to_string())
    .execute(&server.pool)
    .await
    .unwrap();
    let tip = stream_tip(&server).await;

    replace(&server, book, tracks[0]).await.assert_ok();

    assert!(epub.exists());
    assert_eq!(
        count(
            &server,
            "SELECT COUNT(*) FROM book_files WHERE book_id = $1",
            book
        )
        .await,
        1
    );
    let (status, format, _) = book_state(&server, book).await;
    assert_eq!((status.as_str(), format.as_str()), ("wanted", "both"));

    let sent = wants_sent(&server, book, tip).await;
    assert_eq!(sent.len(), 1, "only the audio is wanted: {sent:?}");
    assert_eq!(sent[0]["source_id"], json!(format!("{book}:audiobook")));
    assert_eq!(sent[0]["media_type"], json!("audiobook"));
}

#[tokio::test]
async fn a_track_of_another_book_replaces_nothing() {
    let Rig {
        server,
        book,
        tracks,
        paths,
    } = rig("audiobook").await;
    let (other, other_tracks) =
        seed_audiobook(&server, "Warbreaker", &[file("01.mp3", 60.0, Audio::None)]).await;

    replace(&server, book, other_tracks[0])
        .await
        .assert_status(StatusCode::NOT_FOUND);

    assert_eq!(
        count(
            &server,
            "SELECT COUNT(*) FROM audiobook_files WHERE book_id = $1",
            book
        )
        .await,
        3
    );
    assert_eq!(
        count(
            &server,
            "SELECT COUNT(*) FROM audiobook_files WHERE book_id = $1",
            other
        )
        .await,
        1
    );
    assert!(paths.iter().all(|p| p.exists()));
    let (status, _, rejected) = book_state(&server, book).await;
    assert_eq!((status.as_str(), rejected), ("none", json!([])));
    let _ = tracks;
}

/// The ebook's replace mirrors the audiobook's: a book that keeps its
/// audiobook is still searched for, for its ebook only.
#[tokio::test]
async fn replacing_the_ebook_of_a_book_with_audio_wants_only_the_ebook() {
    let Rig {
        server,
        book,
        paths,
        ..
    } = rig("audiobook").await;
    let epub = PathBuf::from(server.storage_root()).join("Elantris.epub");
    std::fs::write(&epub, b"epub").unwrap();
    let ebook = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO book_files (id, book_id, format, file_path, size_bytes, available, source_metadata) VALUES ($1, $2, 'EPUB', $3, 4, TRUE, $4)",
    )
    .bind(ebook)
    .bind(book)
    .bind(epub.to_string_lossy().to_string())
    .bind(json!({ "release_title": "Elantris.EPUB-GRP" }))
    .execute(&server.pool)
    .await
    .unwrap();
    let tip = stream_tip(&server).await;

    server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/library/book/{book}/replace"),
            &json!({ "file_id": ebook, "reason": null }),
        )
        .await
        .assert_ok();

    assert_eq!(
        count(
            &server,
            "SELECT COUNT(*) FROM book_files WHERE book_id = $1",
            book
        )
        .await,
        0
    );
    assert_eq!(
        count(
            &server,
            "SELECT COUNT(*) FROM audiobook_files WHERE book_id = $1",
            book
        )
        .await,
        3
    );
    assert!(
        paths.iter().all(|p| p.exists()),
        "the audiobook stays on disk"
    );
    let (status, format, _) = book_state(&server, book).await;
    assert_eq!((status.as_str(), format.as_str()), ("wanted", "both"));

    let sent = wants_sent(&server, book, tip).await;
    assert_eq!(sent.len(), 1, "only the ebook is wanted: {sent:?}");
    assert_eq!(sent[0]["source_id"], json!(format!("{book}:ebook")));
    assert_eq!(sent[0]["media_type"], json!("book"));
    assert_eq!(sent[0]["manual"], json!(true));
    assert_eq!(
        sent[0]["excluded_releases"],
        json!([{ "release_title": "Elantris.EPUB-GRP" }])
    );
}

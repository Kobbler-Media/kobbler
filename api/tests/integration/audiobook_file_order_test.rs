use crate::common::audiobooks::*;
use crate::common::*;
use kobbler_db::repositories::audiobook_files;
use kobbler_db::repositories::audiobook_files::AudiobookFileInput;
use kobbler_db::repositories::audiobook_transcripts;
use kobbler_db::repositories::audiobook_transcripts::TranscriptSegmentInput;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

fn order_url(book: Uuid) -> String {
    format!("/api/v1/admin/books/{book}/audio-files/order")
}

async fn file_order(server: &TestServer, book: Uuid) -> Vec<Uuid> {
    let files: Vec<Value> = server
        .admin_client()
        .get(&format!("/api/v1/admin/books/{book}/audio-files"))
        .await
        .json();
    files
        .iter()
        .enumerate()
        .map(|(i, f)| {
            assert_eq!(f["file_index"], json!(i), "{files:?}");
            f["id"].as_str().unwrap().parse().unwrap()
        })
        .collect()
}

async fn order_saved(server: &TestServer, book: Uuid) -> Vec<bool> {
    let files: Vec<Value> = server
        .admin_client()
        .get(&format!("/api/v1/admin/books/{book}/audio-files"))
        .await
        .json();
    files
        .iter()
        .map(|f| f["order_manual"].as_bool().expect("order_manual"))
        .collect()
}

async fn transcribe(server: &TestServer, file: Uuid, text: &str) {
    let segment = TranscriptSegmentInput {
        segment_index: 0,
        start_seconds: 1.0,
        end_seconds: 2.0,
        text: text.into(),
        avg_logprob: None,
        no_speech_prob: None,
        compression_ratio: None,
    };
    audiobook_transcripts::insert_segments(&server.pool, file, &[segment], None)
        .await
        .unwrap();
}

async fn three_parts(server: &TestServer) -> (Uuid, Vec<Uuid>) {
    let (book, files) = seed_audiobook(
        server,
        "Three Parts",
        &[
            file("Part 1.mp3", 100.0, Audio::None),
            file("Part 2.mp3", 200.0, Audio::None),
            file("Part 3.mp3", 300.0, Audio::None),
        ],
    )
    .await;
    for (f, name) in files.iter().zip(["One", "Two", "Three"]) {
        store(server, *f, "embedded", &[(name, 0.0, 10.0)]).await;
        transcribe(server, *f, name).await;
    }
    (book, files)
}

async fn new_file(server: &TestServer, book: Uuid, name: &str) -> Uuid {
    audiobook_files::create(
        &server.pool,
        AudiobookFileInput {
            book_id: book,
            format: "MP3".into(),
            file_path: format!("/audiobooks/{book}/{name}"),
            ..Default::default()
        },
    )
    .await
    .unwrap()
}

#[tokio::test]
async fn reordering_files_carries_chapters_and_transcripts_along() {
    let server = TestServer::start_api_only().await;
    let contributor = create_user_client(&server, "c@test.com", "contributor").await;
    let (book, f) = three_parts(&server).await;

    contributor
        .put_json(&order_url(book), &json!({ "file_ids": [f[2], f[0], f[1]] }))
        .await
        .assert_status(StatusCode::NO_CONTENT);

    assert_eq!(file_order(&server, book).await, vec![f[2], f[0], f[1]]);

    let chapters: Vec<Value> = server
        .admin_client()
        .get(&format!("/api/v1/admin/books/{book}/chapters"))
        .await
        .json();
    let timeline: Vec<(&str, f64)> = chapters
        .iter()
        .map(|c| {
            (
                c["title"].as_str().unwrap(),
                c["global_start_seconds"].as_f64().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        timeline,
        vec![("Three", 0.0), ("One", 300.0), ("Two", 400.0)]
    );

    let segments: Vec<Value> = server
        .admin_client()
        .get(&format!("/api/v1/admin/books/{book}/transcript/segments"))
        .await
        .json();
    let texts: Vec<&str> = segments
        .iter()
        .map(|s| s["text"].as_str().unwrap())
        .collect();
    assert_eq!(texts, vec!["Three", "One", "Two"]);
}

#[tokio::test]
async fn a_saved_order_outlasts_reading_the_files_again() {
    let server = TestServer::start_api_only().await;
    let (book, f) = three_parts(&server).await;
    server
        .admin_client()
        .put_json(&order_url(book), &json!({ "file_ids": [f[1], f[2], f[0]] }))
        .await
        .assert_status(StatusCode::NO_CONTENT);

    audiobook_files::reindex_file_order(&server.pool, book)
        .await
        .unwrap();
    assert_eq!(file_order(&server, book).await, vec![f[1], f[2], f[0]]);

    let late = new_file(&server, book, "Part 4.mp3").await;
    audiobook_files::reindex_file_order(&server.pool, book)
        .await
        .unwrap();
    assert_eq!(
        file_order(&server, book).await,
        vec![f[1], f[2], f[0], late]
    );
}

#[tokio::test]
async fn the_files_say_whether_someone_saved_their_order() {
    let server = TestServer::start_api_only().await;
    let (book, f) = three_parts(&server).await;
    assert_eq!(order_saved(&server, book).await, vec![false; 3]);

    server
        .admin_client()
        .put_json(&order_url(book), &json!({ "file_ids": [f[2], f[1], f[0]] }))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert_eq!(order_saved(&server, book).await, vec![true; 3]);

    for id in &f {
        audiobook_files::delete(&server.pool, *id).await.unwrap();
    }
    new_file(&server, book, "Disc 1.mp3").await;
    audiobook_files::reindex_file_order(&server.pool, book)
        .await
        .unwrap();
    assert_eq!(order_saved(&server, book).await, vec![false]);
}

#[tokio::test]
async fn files_without_a_saved_order_sort_naturally() {
    let server = TestServer::start_api_only().await;
    let (book, f) = seed_audiobook(
        &server,
        "Unsorted",
        &[
            file("Part 10.mp3", 10.0, Audio::None),
            file("Part 2.mp3", 10.0, Audio::None),
            file("Part 1.mp3", 10.0, Audio::None),
        ],
    )
    .await;

    audiobook_files::reindex_file_order(&server.pool, book)
        .await
        .unwrap();
    assert_eq!(file_order(&server, book).await, vec![f[2], f[1], f[0]]);
}

#[tokio::test]
async fn a_new_set_of_files_drops_the_saved_order() {
    let server = TestServer::start_api_only().await;
    let (book, f) = three_parts(&server).await;
    server
        .admin_client()
        .put_json(&order_url(book), &json!({ "file_ids": [f[2], f[1], f[0]] }))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    for id in &f {
        audiobook_files::delete(&server.pool, *id).await.unwrap();
    }

    let second = new_file(&server, book, "Disc 2.mp3").await;
    let first = new_file(&server, book, "Disc 1.mp3").await;
    audiobook_files::reindex_file_order(&server.pool, book)
        .await
        .unwrap();
    assert_eq!(file_order(&server, book).await, vec![first, second]);
}

#[tokio::test]
async fn the_order_names_each_file_of_the_book_once() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let (book, f) = three_parts(&server).await;
    let (_, other) = seed_audiobook(&server, "Other", &[file("x.mp3", 5.0, Audio::None)]).await;

    for ids in [
        json!([f[0], f[1]]),
        json!([f[0], f[1], f[1]]),
        json!([f[0], f[1], f[2], f[2]]),
        json!([f[0], f[1], other[0]]),
    ] {
        admin
            .put_json(&order_url(book), &json!({ "file_ids": ids }))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    assert_eq!(file_order(&server, book).await, f);

    admin
        .put_json(&order_url(Uuid::new_v4()), &json!({ "file_ids": [] }))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn listeners_cannot_reorder_files() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "v@test.com", "viewer").await;
    let (book, f) = three_parts(&server).await;

    viewer
        .put_json(&order_url(book), &json!({ "file_ids": [f[2], f[1], f[0]] }))
        .await
        .assert_status(StatusCode::FORBIDDEN);
    assert_eq!(file_order(&server, book).await, f);
}

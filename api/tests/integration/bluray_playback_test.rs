//! Playing a Blu-ray: a client that opens disc images gets the image and the
//! title to play; every other client gets the title remuxed or transcoded.

use crate::common::bluray::{probed_folder, probed_image, probed_truehd_folder};
use crate::common::server::TestServer;
use serde_json::{Value, json};
use std::time::Duration;
use uuid::Uuid;

const MINUTE_MKV: &[u8] = include_bytes!("../fixtures/playback/minute.mkv");

fn vlc(disc_formats: &[&str]) -> Value {
    json!({
        "video_codecs": ["h264", "hevc"],
        "audio_codecs": ["aac", "ac3", "truehd"],
        "containers": ["mp4", "mkv", "ts"],
        "disc_formats": disc_formats,
    })
}

fn browser() -> Value {
    json!({ "video_codecs": ["h264"], "audio_codecs": ["aac"], "containers": ["mp4"] })
}

async fn open(
    server: &TestServer,
    file_id: Uuid,
    caps: Value,
    disc_playlist: Option<i32>,
) -> crate::common::TestResponse {
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/playback/sessions",
            &json!({
                "media_type": "movie",
                "file_id": file_id.to_string(),
                "capabilities": caps,
                "disc_playlist": disc_playlist,
            }),
        )
        .await
}

async fn session(
    server: &TestServer,
    file_id: Uuid,
    caps: Value,
    disc_playlist: Option<i32>,
) -> Value {
    let resp = open(server, file_id, caps, disc_playlist).await;
    resp.assert_ok();
    resp.json()
}

/// The playlist names at least one segment, and the segment comes back.
async fn plays(server: &TestServer, session: &Value) {
    let client = server.api_client();
    let id = session["session_id"].as_str().unwrap();
    let playlist_url = format!("/api/v1/admin/playback/sessions/{id}/stream.m3u8?g=0");
    let deadline = std::time::Instant::now() + Duration::from_secs(30);
    let playlist = loop {
        let resp = client.get(&playlist_url).await;
        let text = resp.text();
        if resp.status.is_success() && text.lines().any(|l| l.starts_with("segments/")) {
            break text;
        }
        assert!(
            std::time::Instant::now() < deadline,
            "no segment: {} {text}",
            resp.status
        );
        tokio::time::sleep(Duration::from_millis(100)).await;
    };
    let segment = playlist
        .lines()
        .find(|l| l.starts_with("segments/"))
        .unwrap();
    let resp = client
        .get(&format!("/api/v1/admin/playback/sessions/{id}/{segment}"))
        .await;
    resp.assert_ok();
    assert!(!resp.bytes().is_empty());
}

#[tokio::test]
async fn a_disc_capable_player_opens_the_image_at_the_main_title() {
    let server = TestServer::start_api_only().await;
    let (file_id, path) = probed_image(&server).await;

    let session = session(&server, file_id, vlc(&["bluray"]), None).await;

    assert_eq!(session["method"], "direct_play");
    assert_eq!(
        session["disc"],
        json!({"format": "bluray", "playlist": 800})
    );
    let chapters: Vec<f64> = session["chapters"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["start_seconds"].as_f64().unwrap())
        .collect();
    assert_eq!(chapters, vec![0.0, 5.0, 10.0, 15.0]);
    let audio: Vec<&str> = session["audio_tracks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["language"].as_str().unwrap())
        .collect();
    assert_eq!(audio, vec!["eng", "fra"]);

    let direct = session["direct_url"].as_str().unwrap();
    let resp = server
        .api_client()
        .get_with_header(direct, "Range", "bytes=0-2047")
        .await;
    assert_eq!(resp.status.as_u16(), 206);
    assert_eq!(resp.bytes(), &std::fs::read(&path).unwrap()[..2048]);
}

#[tokio::test]
async fn players_without_disc_support_get_the_main_title_remuxed_or_transcoded() {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = probed_image(&server).await;

    for (caps, method) in [(vlc(&[]), "remux"), (browser(), "audio_transcode")] {
        let session = session(&server, file_id, caps, None).await;
        assert_eq!(session["method"], method);
        assert!(session.get("disc").is_none(), "{session}");
        assert!((session["duration_seconds"].as_f64().unwrap() - 181.0).abs() < 0.5);
        plays(&server, &session).await;
    }
}

#[tokio::test]
async fn a_truehd_title_is_remuxed_for_a_player_that_decodes_truehd_and_transcoded_for_one_that_does_not()
 {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = probed_truehd_folder(&server).await;

    for (caps, method) in [(vlc(&[]), "remux"), (browser(), "audio_transcode")] {
        let session = session(&server, file_id, caps, None).await;
        assert_eq!(session["method"], method);
        let audio: Vec<&str> = session["audio_tracks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a["codec"].as_str().unwrap())
            .collect();
        assert_eq!(audio, vec!["truehd", "truehd"], "{session}");
        plays(&server, &session).await;
    }
}

#[tokio::test]
async fn a_bdmv_folder_is_remuxed_even_for_a_disc_capable_player() {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = probed_folder(&server).await;

    let session = session(&server, file_id, vlc(&["bluray"]), None).await;

    assert_eq!(session["method"], "remux");
    plays(&server, &session).await;
}

#[tokio::test]
async fn an_extra_plays_by_its_playlist() {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = probed_folder(&server).await;

    let session = session(&server, file_id, vlc(&[]), Some(250)).await;

    assert!(
        (session["duration_seconds"].as_f64().unwrap() - 61.0).abs() < 0.5,
        "{session}"
    );
    assert!(session.get("chapters").is_none(), "{session}");
    assert!(
        session
            .get("skip_segments")
            .is_none_or(|s| s.as_array().is_some_and(Vec::is_empty))
    );
    plays(&server, &session).await;
}

#[tokio::test]
async fn a_title_the_disc_does_not_list_is_not_found() {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = probed_folder(&server).await;

    let resp = open(&server, file_id, vlc(&[]), Some(0)).await;

    assert_eq!(resp.status.as_u16(), 404);
}

#[tokio::test]
async fn a_title_of_a_file_that_is_no_disc_is_a_bad_request() {
    let server = TestServer::start_api_only().await;
    let path = std::path::Path::new(&server.storage_root()).join("minute.mkv");
    std::fs::write(&path, MINUTE_MKV).unwrap();
    let file_id = crate::common::bluray::movie_file(&server, &path).await;

    let resp = open(&server, file_id, vlc(&[]), Some(800)).await;

    assert_eq!(resp.status.as_u16(), 400);
}

#[tokio::test]
async fn a_movies_extras_are_the_other_titles_on_its_disc() {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = probed_folder(&server).await;
    let movie_id: Uuid = sqlx::query_scalar("SELECT movie_id FROM movie_files WHERE id = $1")
        .bind(file_id)
        .fetch_one(&server.pool)
        .await
        .unwrap();

    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/movies/{movie_id}/extras"))
        .await;

    resp.assert_ok();
    let extras: Value = resp.json();
    assert_eq!(extras.as_array().unwrap().len(), 1, "{extras}");
    assert_eq!(extras[0]["file_id"], file_id.to_string());
    assert_eq!(extras[0]["disc_playlist"], 250);
    assert_eq!(extras[0]["kind"], "extra");
    assert!((extras[0]["duration_seconds"].as_f64().unwrap() - 61.0).abs() < 0.5);
}

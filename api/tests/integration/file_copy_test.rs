//! Which copy of a title is on disk: the release a Kobload import came from is
//! kept with the file and shown wherever the file is listed.

use crate::common::audiobooks::{Audio, write_audio};
use crate::common::*;
use kobbler_db::repositories::tv_episode_files;
use reqwest::StatusCode;
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;
use wiremock::matchers::{method, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

const MOVIE_RELEASE: &str = "Copy.Movie.2024.720p.WEB-DL-CAKES";
const EPISODE_RELEASE: &str = "Copy.Show.S01E01.720p.HDTV-CAKES";
const AUDIOBOOK_RELEASE: &str = "Copy Author - Copy Book (2024) MP3";

struct Rig {
    server: TestServer,
    kobload: MockServer,
}

async fn rig() -> Rig {
    let kobload = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(204))
        .mount(&kobload)
        .await;
    let server = TestServer::start_api_only().await;
    configure_kobload_at(&server, &kobload.uri()).await;
    Rig { server, kobload }
}

async fn created(server: &TestServer, path: &str, body: Value) -> Uuid {
    let row: Value = server.admin_client().post_json(path, &body).await.json();
    row["id"].as_str().unwrap().parse().unwrap()
}

fn release(title: &str) -> Value {
    json!({ "title": title, "indexer": "NZBgeek", "protocol": "usenet", "size": 2048 })
}

impl Rig {
    async fn import(&self, metadata: Value, release_title: &str, files: &[(&str, Vec<u8>)]) {
        let download_id = Uuid::now_v7();
        Mock::given(method("GET"))
            .and(path_regex(format!(
                r"^/api/v1/downloads/{download_id}/files/.+$"
            )))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(files[0].1.clone()))
            .mount(&self.kobload)
            .await;
        let files: Vec<Value> = files
            .iter()
            .map(|(name, bytes)| {
                json!({
                    "path": name,
                    "size": bytes.len(),
                    "extension": name.rsplit('.').next().unwrap(),
                    "classification": { "role": "main_content", "confidence": 0.9 },
                })
            })
            .collect();
        self.server
            .api_client()
            .post_json(
                &format!("/api/v1/ingest/{}", self.server.ingest_token),
                &json!({
                    "download_id": download_id,
                    "status": "completed",
                    "name": release_title,
                    "metadata": metadata,
                    "release_info": release(release_title),
                    "files": files,
                }),
            )
            .await
            .assert_success();
        self.server.process_pending_ingest_jobs().await;
    }

    async fn get(&self, path: &str) -> Value {
        let resp = self.server.admin_client().get(path).await;
        assert_eq!(resp.status, StatusCode::OK, "GET {path}");
        resp.json()
    }
}

fn mp3(album: &str) -> Vec<u8> {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("part.mp3");
    write_audio(
        &path,
        &Audio::Tone(1.0),
        &[
            ("album", album),
            ("title", album),
            ("album_artist", "Copy Author"),
        ],
    );
    std::fs::read(&path).unwrap()
}

#[tokio::test]
async fn a_movie_import_keeps_the_release_it_came_from() {
    let rig = rig().await;
    let movie_id = created(
        &rig.server,
        "/api/v1/admin/movies",
        json!({ "title": "Copy Movie" }),
    )
    .await;

    rig.import(
        json!({ "source_type": "movie", "movie_id": movie_id }),
        MOVIE_RELEASE,
        &[("Copy.Movie.2024.720p.WEB-DL-CAKES.mkv", vec![0u8; 2048])],
    )
    .await;

    let files = rig
        .get(&format!("/api/v1/admin/movies/{movie_id}/files"))
        .await;
    assert_eq!(files.as_array().unwrap().len(), 1, "{files}");
    assert_eq!(files[0]["release_title"], MOVIE_RELEASE, "{files}");
    assert_eq!(files[0]["source_metadata"]["indexer"], "NZBgeek", "{files}");
}

struct Show {
    show_id: Uuid,
    season_id: Uuid,
    episodes: [Uuid; 2],
}

async fn show(server: &TestServer) -> Show {
    let show_id = created(
        server,
        "/api/v1/admin/tv/shows",
        json!({ "title": "Copy Show" }),
    )
    .await;
    let season_id = created(
        server,
        &format!("/api/v1/admin/tv/shows/{show_id}/seasons"),
        json!({ "season_identifier": "1", "season_sort_order": 1 }),
    )
    .await;
    let mut episodes = [Uuid::nil(); 2];
    for (slot, n) in episodes.iter_mut().zip(1..) {
        *slot = created(
            server,
            &format!("/api/v1/admin/tv/seasons/{season_id}/episodes"),
            json!({ "episode_identifier": n.to_string(), "episode_sort_order": n, "title": format!("Ep {n}") }),
        )
        .await;
    }
    Show {
        show_id,
        season_id,
        episodes,
    }
}

fn episode_in(episodes: &Value, id: Uuid) -> &Value {
    episodes
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["id"] == id.to_string())
        .unwrap()
}

#[tokio::test]
async fn an_episode_import_shows_its_release_on_the_file_and_in_the_show_and_season() {
    let rig = rig().await;
    let s = show(&rig.server).await;

    rig.import(
        json!({
            "source_type": "tv_episode",
            "show_id": s.show_id,
            "season_id": s.season_id,
            "episode_id": s.episodes[0],
        }),
        EPISODE_RELEASE,
        &[("Copy.Show.S01E01.720p.HDTV-CAKES.mkv", vec![0u8; 2048])],
    )
    .await;

    let files = rig
        .get(&format!(
            "/api/v1/admin/tv/episodes/{}/files",
            s.episodes[0]
        ))
        .await;
    assert_eq!(files[0]["release_title"], EPISODE_RELEASE, "{files}");

    let detail = rig
        .get(&format!("/api/v1/admin/tv/shows/{}", s.show_id))
        .await;
    let season = rig
        .get(&format!("/api/v1/admin/tv/seasons/{}", s.season_id))
        .await;
    let single = rig
        .get(&format!("/api/v1/admin/tv/episodes/{}", s.episodes[0]))
        .await;
    for (name, episodes) in [
        ("show", &detail["seasons"][0]["episodes"]),
        ("season", &season["episodes"]),
    ] {
        let file = &episode_in(episodes, s.episodes[0])["file"];
        assert_eq!(file["release_title"], EPISODE_RELEASE, "{name}: {file}");
        assert_eq!(file["file_size"], 2048, "{name}: {file}");
        assert!(
            file["file_name"].as_str().unwrap().ends_with(".mkv"),
            "{name}: {file}"
        );
        assert!(file.get("quality").is_some(), "{name}: {file}");
        let missing = episode_in(episodes, s.episodes[1]);
        assert!(missing["file"].is_null(), "{name}: {missing}");
    }
    assert_eq!(single["file"]["release_title"], EPISODE_RELEASE, "{single}");
}

async fn episode_file(
    pool: &PgPool,
    episode_id: Uuid,
    release: Option<&str>,
    hours_old: i32,
    available: bool,
) {
    let id = tv_episode_files::create(
        pool,
        tv_episode_files::EpisodeFileInput {
            file_path: format!("/test/copy/{}.mkv", Uuid::now_v7()),
            file_size: Some(1000),
            file_fingerprint: None,
            format: "mkv".to_string(),
            quality: Some(json!({ "resolution": "720p", "source": "HDTV" })),
            languages: None,
            subtitles: None,
            source_type: Some("test".to_string()),
            source_metadata: release.map(|r| json!({ "release_title": r })),
            video_codec: None,
            video_width: None,
            video_height: None,
            video_bitrate_kbps: None,
            framerate: None,
            bit_depth: None,
            is_hdr: false,
            is_interlaced: false,
            hdr_format: None,
            duration_seconds: None,
            container: None,
            overall_bitrate_kbps: None,
        },
    )
    .await
    .unwrap();
    tv_episode_files::link_episodes_with_mode(
        pool,
        id,
        &[episode_id],
        kobbler_core::file_link_mode::FileLinkMode::AddCopy,
    )
    .await
    .unwrap();
    sqlx::query(
        "UPDATE tv_episode_files SET available = $2, created_at = NOW() - ($3 || ' hours')::interval WHERE id = $1",
    )
    .bind(id)
    .bind(available)
    .bind(hours_old.to_string())
    .execute(pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn an_episode_summarises_its_newest_file_on_disk() {
    type Case = (
        &'static str,
        &'static [(Option<&'static str>, i32, bool)],
        Option<&'static str>,
    );
    let cases: [Case; 4] = [
        ("one file", &[(Some("A.720p"), 1, true)], Some("A.720p")),
        (
            "newest wins",
            &[(Some("Old.480p"), 5, true), (Some("New.1080p"), 1, true)],
            Some("New.1080p"),
        ),
        (
            "missing file skipped",
            &[(Some("Gone"), 1, false), (Some("Here"), 5, true)],
            Some("Here"),
        ),
        ("no release recorded", &[(None, 1, true)], None),
    ];
    let server = TestServer::start_api_only().await;
    for (name, files, expected) in cases {
        let s = show(&server).await;
        for (release, hours, available) in files {
            episode_file(&server.pool, s.episodes[0], *release, *hours, *available).await;
        }
        let season: Value = server
            .admin_client()
            .get(&format!("/api/v1/admin/tv/seasons/{}", s.season_id))
            .await
            .json();
        let file = &episode_in(&season["episodes"], s.episodes[0])["file"];
        assert_eq!(file["release_title"].as_str(), expected, "{name}: {file}");
        assert_eq!(file["quality"], "720p HDTV", "{name}: {file}");
    }
}

#[tokio::test]
async fn an_episode_whose_only_file_is_missing_has_no_summary() {
    let server = TestServer::start_api_only().await;
    let s = show(&server).await;
    episode_file(&server.pool, s.episodes[0], Some("Gone"), 1, false).await;
    let season: Value = server
        .admin_client()
        .get(&format!("/api/v1/admin/tv/seasons/{}", s.season_id))
        .await
        .json();
    assert!(
        episode_in(&season["episodes"], s.episodes[0])["file"].is_null(),
        "{season}"
    );
}

#[tokio::test]
async fn every_part_of_a_multi_file_audiobook_keeps_its_release() {
    let rig = rig().await;

    rig.import(
        json!({}),
        AUDIOBOOK_RELEASE,
        &[
            ("Copy.Book.01.mp3", mp3("Copy Book")),
            ("Copy.Book.02.mp3", mp3("Copy Book")),
        ],
    )
    .await;

    let mut book_id = None;
    for _ in 0..80 {
        book_id = sqlx::query_scalar::<_, Uuid>(
            "SELECT book_id FROM audiobook_files GROUP BY book_id HAVING COUNT(*) = 2",
        )
        .fetch_optional(&rig.server.pool)
        .await
        .unwrap();
        if book_id.is_some() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    let book_id = book_id.expect("both parts filed");
    let files = rig
        .get(&format!("/api/v1/admin/books/{book_id}/audio-files"))
        .await;
    let files = files.as_array().unwrap();
    assert_eq!(files.len(), 2);
    for f in files {
        assert_eq!(f["release_title"], AUDIOBOOK_RELEASE, "{f}");
    }
}

#[tokio::test]
async fn file_lists_need_a_signed_in_user() {
    let server = TestServer::start_api_only().await;
    let s = show(&server).await;
    let movie_id = created(
        &server,
        "/api/v1/admin/movies",
        json!({ "title": "Copy Movie" }),
    )
    .await;
    let viewer = create_user_client(&server, "copy-viewer@test.local", "viewer").await;
    for path in [
        format!("/api/v1/admin/movies/{movie_id}/files"),
        format!("/api/v1/admin/tv/episodes/{}/files", s.episodes[0]),
        format!("/api/v1/admin/tv/shows/{}", s.show_id),
        format!("/api/v1/admin/tv/seasons/{}", s.season_id),
        format!("/api/v1/admin/books/{}/audio-files", Uuid::now_v7()),
    ] {
        assert_eq!(
            server.api_client().get(&path).await.status,
            StatusCode::UNAUTHORIZED,
            "{path}"
        );
        assert_eq!(
            viewer.get(&path).await.status,
            StatusCode::OK,
            "viewer {path}"
        );
    }
}

#[tokio::test]
async fn an_unknown_show_or_season_is_not_found() {
    let server = TestServer::start_api_only().await;
    for path in [
        format!("/api/v1/admin/tv/shows/{}", Uuid::now_v7()),
        format!("/api/v1/admin/tv/seasons/{}", Uuid::now_v7()),
    ] {
        assert_eq!(
            server.admin_client().get(&path).await.status,
            StatusCode::NOT_FOUND,
            "{path}"
        );
    }
}

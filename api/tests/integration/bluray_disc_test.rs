//! Blu-ray backups in the library: a disc image or a BDMV folder is one movie
//! file, and its probe reads the titles, tracks and chapters off the disc.

use crate::common::bluray::{
    NO_DISCDB, movie_file, probe, probed_folder, probed_image, unpack_folder, unpack_image,
};
use crate::common::server::{TestServer, create_user_client};
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::media_root_scan::MediaRootScanHandler;
use serde_json::{Value, json};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::method;
use wiremock::{Mock, MockServer, ResponseTemplate};

async fn titles(server: &TestServer, file_id: Uuid) -> Vec<(i32, String, Option<String>)> {
    sqlx::query_as(
        "SELECT playlist, kind, name FROM disc_titles WHERE movie_file_id = $1 ORDER BY playlist",
    )
    .bind(file_id)
    .fetch_all(&server.pool)
    .await
    .unwrap()
}

async fn disc_playlist(server: &TestServer, file_id: Uuid) -> Option<i32> {
    sqlx::query_scalar("SELECT disc_playlist FROM movie_files WHERE id = $1")
        .bind(file_id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn scan(server: &TestServer, root_id: Uuid) {
    MediaRootScanHandler::new(
        server.pool.clone(),
        server.nats_publisher.clone(),
        server.search_backend_arc(),
        Arc::new(Semaphore::new(1)),
        server.runtime_config.clone(),
        Arc::new(AtomicBool::new(false)),
    )
    .execute(
        Uuid::now_v7(),
        json!({"media_root_id": root_id}),
        CancellationToken::new(),
    )
    .await
    .unwrap();
}

#[tokio::test]
async fn scan_takes_a_disc_image_and_a_bdmv_folder_as_one_file_each() {
    let server = TestServer::start_api_only().await;
    let root = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(root.path().join("Image Movie (2026)")).unwrap();
    unpack_image(
        &root
            .path()
            .join("Image Movie (2026)/Image Movie (2026).iso"),
    );
    let folder = root.path().join("Folder Movie (2025)");
    unpack_folder(&folder);
    let root_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO media_roots (id, name, path, media_type) VALUES ($1, 'Movies', $2, 'movie')",
    )
    .bind(root_id)
    .bind(root.path().to_string_lossy().as_ref())
    .execute(&server.pool)
    .await
    .unwrap();

    scan(&server, root_id).await;

    let mut found: Vec<String> =
        sqlx::query_scalar("SELECT file_path FROM media_root_files WHERE media_root_id = $1")
            .bind(root_id)
            .fetch_all(&server.pool)
            .await
            .unwrap();
    found.sort();
    let mut want = vec![
        folder.to_string_lossy().into_owned(),
        root.path()
            .join("Image Movie (2026)/Image Movie (2026).iso")
            .to_string_lossy()
            .into_owned(),
    ];
    want.sort();
    assert_eq!(found, want);
}

// A disc of episodes has no way to say which episode is which.
#[tokio::test]
async fn scan_of_a_tv_library_passes_over_discs() {
    let server = TestServer::start_api_only().await;
    let root = tempfile::tempdir().unwrap();
    let season = root.path().join("Disc Show/Season 1");
    std::fs::create_dir_all(&season).unwrap();
    std::fs::write(season.join("Disc Show S01 D1.iso"), b"").unwrap();
    std::fs::write(season.join("Disc Show S01E01.mkv"), b"").unwrap();
    unpack_folder(&season.join("Disc Show S01 D2"));
    let root_id = Uuid::now_v7();
    sqlx::query("INSERT INTO media_roots (id, name, path, media_type) VALUES ($1, 'TV', $2, 'tv')")
        .bind(root_id)
        .bind(root.path().to_string_lossy().as_ref())
        .execute(&server.pool)
        .await
        .unwrap();

    scan(&server, root_id).await;

    let found: Vec<String> =
        sqlx::query_scalar("SELECT file_path FROM media_root_files WHERE media_root_id = $1")
            .bind(root_id)
            .fetch_all(&server.pool)
            .await
            .unwrap();
    assert_eq!(
        found,
        [season.join("Disc Show S01E01.mkv").to_string_lossy()]
    );
}

#[tokio::test]
async fn probing_a_disc_names_its_titles_from_thediscdb() {
    let server = TestServer::start_api_only().await;
    let discdb = MockServer::start().await;
    let dir = tempfile::tempdir().unwrap();
    unpack_folder(dir.path());
    let hash = kobbler_media::bluray::Disc::open(dir.path())
        .unwrap()
        .scan()
        .unwrap()
        .content_hash;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"data": {"mediaItems": {"nodes": [{
            "releases": [{"discs": [{
                "contentHash": hash,
                "titles": [
                    {"sourceFile": "00800.mpls", "segmentMap": "800", "itemType": "MainMovie", "description": "Disc Movie"},
                    {"sourceFile": "00250.m2ts", "segmentMap": "250", "itemType": "DeletedScene", "description": "The Cut Scene"},
                    {"sourceFile": "00000.mpls", "segmentMap": "0", "itemType": "", "description": ""}
                ]
            }]}]
        }]}}})))
        .mount(&discdb)
        .await;
    let file_id = movie_file(&server, dir.path()).await;

    probe(&server, &discdb.uri(), file_id).await;

    assert_eq!(
        titles(&server, file_id).await,
        vec![
            (250, "deleted_scene".into(), Some("The Cut Scene".into())),
            (800, "main".into(), Some("Disc Movie".into())),
        ]
    );
    assert_eq!(disc_playlist(&server, file_id).await, Some(800));
}

#[tokio::test]
async fn probing_a_disc_thediscdb_does_not_know_guesses_its_titles() {
    let server = TestServer::start_api_only().await;
    let dir = tempfile::tempdir().unwrap();
    unpack_folder(dir.path());
    let file_id = movie_file(&server, dir.path()).await;

    probe(&server, NO_DISCDB, file_id).await;

    assert_eq!(
        titles(&server, file_id).await,
        vec![(250, "extra".into(), None), (800, "main".into(), None)]
    );
}

#[tokio::test]
async fn probing_a_disc_image_reads_the_main_titles_tracks_and_chapters() {
    let server = TestServer::start_api_only().await;
    let dir = tempfile::tempdir().unwrap();
    let image = dir.path().join("movie.iso");
    unpack_image(&image);
    let file_id = movie_file(&server, &image).await;

    probe(&server, NO_DISCDB, file_id).await;

    assert_eq!(disc_playlist(&server, file_id).await, Some(800));
    let (codec, duration): (Option<String>, Option<f64>) =
        sqlx::query_as("SELECT video_codec, duration_seconds FROM movie_files WHERE id = $1")
            .bind(file_id)
            .fetch_one(&server.pool)
            .await
            .unwrap();
    assert_eq!(codec.as_deref(), Some("h264"));
    assert!(
        (duration.unwrap() - 181.0).abs() < 0.5,
        "duration {duration:?}"
    );
    let audio: Vec<Option<String>> = sqlx::query_scalar(
        "SELECT language FROM audio_tracks WHERE movie_file_id = $1 ORDER BY track_index",
    )
    .bind(file_id)
    .fetch_all(&server.pool)
    .await
    .unwrap();
    assert_eq!(audio, vec![Some("eng".into()), Some("fra".into())]);
    let subtitles: Vec<(String, Option<String>)> =
        sqlx::query_as("SELECT codec, language FROM subtitle_tracks WHERE movie_file_id = $1")
            .bind(file_id)
            .fetch_all(&server.pool)
            .await
            .unwrap();
    assert_eq!(
        subtitles,
        vec![("hdmv_pgs_subtitle".into(), Some("eng".into()))]
    );
    let chapters: Vec<f64> = sqlx::query_scalar(
        "SELECT start_seconds FROM video_chapters WHERE movie_file_id = $1 ORDER BY chapter_index",
    )
    .bind(file_id)
    .fetch_all(&server.pool)
    .await
    .unwrap();
    assert_eq!(chapters, vec![0.0, 5.0, 10.0, 15.0]);
}

async fn movie_of(server: &TestServer, file_id: Uuid) -> Uuid {
    sqlx::query_scalar("SELECT movie_id FROM movie_files WHERE id = $1")
        .bind(file_id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

/// A plain video beside the movie's disc, newer than it.
async fn add_newer_video(server: &TestServer, movie_id: Uuid, available: bool) {
    sqlx::query(
        "INSERT INTO movie_files (id, movie_id, file_path, format, available, created_at) \
         VALUES ($1, $2, $3, 'MKV', $4, now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(movie_id)
    .bind(format!("/media/{movie_id}.mkv"))
    .bind(available)
    .execute(&server.pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn a_movie_says_whether_it_plays_from_a_disc_image() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@example.com", "viewer").await;

    let (image, _) = probed_image(&server).await;
    let (folder, _) = probed_folder(&server).await;
    let (replaced, _) = probed_image(&server).await;
    add_newer_video(&server, movie_of(&server, replaced).await, true).await;
    let (kept, _) = probed_image(&server).await;
    add_newer_video(&server, movie_of(&server, kept).await, false).await;
    let unread = movie_file(&server, std::path::Path::new("/media/unread.iso")).await;

    for (what, file_id, expected) in [
        ("an image", image, true),
        ("a folder, which goes out title by title", folder, false),
        ("an image with a newer video", replaced, false),
        ("an image whose newer video is gone", kept, true),
        ("an image not read yet", unread, false),
    ] {
        let movie_id = movie_of(&server, file_id).await;
        let resp = viewer
            .get(&format!("/api/v1/admin/movies/{movie_id}"))
            .await;
        resp.assert_ok();
        assert_eq!(resp.json::<Value>()["is_disc_image"], expected, "{what}");
    }
}

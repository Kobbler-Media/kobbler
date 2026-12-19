//! Blu-ray fixtures: a synthetic BDMV folder and a disc image cut from it.

use super::server::TestServer;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::media_probe::MediaProbeHandler;
use serde_json::json;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

/// Nothing listens here: TheDiscDB lookups fail and titles are guessed.
pub const NO_DISCDB: &str = "http://127.0.0.1:9";

fn fixture(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/bluray")
        .join(name)
}

/// Playlist 800 runs 181s with English and French audio, a PGS track and
/// chapters every 5s; 250 runs 61s of video with black bars 12 of its 90 rows high baked
/// in above and below; 0 runs 3s.
pub fn unpack_folder(into: &Path) {
    let archive = std::fs::File::open(fixture("folder.tar.gz")).unwrap();
    tar::Archive::new(flate2::read::GzDecoder::new(archive))
        .unpack(into)
        .unwrap();
}

/// Playlist 800 of the folder, alone in a UDF 2.50 image.
pub fn unpack_image(to: &Path) {
    let mut gz = flate2::read::GzDecoder::new(std::fs::File::open(fixture("main.iso.gz")).unwrap());
    std::io::copy(&mut gz, &mut std::fs::File::create(to).unwrap()).unwrap();
}

pub async fn movie_file(server: &TestServer, path: &Path) -> Uuid {
    let movie_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, year, identifiers) VALUES ($1, 'Disc Movie', 2026, '{}')",
    )
    .bind(movie_id)
    .execute(&server.pool)
    .await
    .unwrap();
    let file_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movie_files (id, movie_id, file_path, format) VALUES ($1, $2, $3, 'ISO')",
    )
    .bind(file_id)
    .bind(movie_id)
    .bind(path.to_string_lossy().as_ref())
    .execute(&server.pool)
    .await
    .unwrap();
    file_id
}

pub async fn probe(server: &TestServer, thediscdb_url: &str, file_id: Uuid) {
    MediaProbeHandler::new(
        server.pool.clone(),
        server.nats_publisher.clone(),
        server.runtime_config.clone(),
        Arc::new(Semaphore::new(1)),
        thediscdb_url.to_string(),
    )
    .execute(
        Uuid::now_v7(),
        json!({"file_id": file_id, "media_type": "movie"}),
        CancellationToken::new(),
    )
    .await
    .unwrap();
}

/// A probed disc image in the server's storage.
pub async fn probed_image(server: &TestServer) -> (Uuid, PathBuf) {
    let path = Path::new(&server.storage_root()).join(format!("{}.iso", Uuid::new_v4()));
    unpack_image(&path);
    let file_id = movie_file(server, &path).await;
    probe(server, NO_DISCDB, file_id).await;
    (file_id, path)
}

/// A probed BDMV folder in the server's storage.
pub async fn probed_folder(server: &TestServer) -> (Uuid, PathBuf) {
    let path = Path::new(&server.storage_root()).join(Uuid::new_v4().to_string());
    unpack_folder(&path);
    let file_id = movie_file(server, &path).await;
    probe(server, NO_DISCDB, file_id).await;
    (file_id, path)
}

/// The probed folder with playlist 800's audio in TrueHD, as most features ship it.
pub async fn probed_truehd_folder(server: &TestServer) -> (Uuid, PathBuf) {
    let path = Path::new(&server.storage_root()).join(Uuid::new_v4().to_string());
    unpack_folder(&path);
    let clip = path.join("BDMV/STREAM/00800.m2ts");
    let truehd = clip.with_extension("truehd.m2ts");
    let status = std::process::Command::new("ffmpeg")
        // The clip info maps the playlist onto the clip's own timestamps.
        .args(["-v", "error", "-copyts", "-i"])
        .arg(&clip)
        .args([
            "-map",
            "0",
            "-c",
            "copy",
            "-c:a",
            "truehd",
            "-strict",
            "experimental",
        ])
        // The playlist names its streams by PID.
        .args(["-streamid", "0:0x1011", "-streamid", "1:0x1100"])
        .args(["-streamid", "2:0x1101", "-streamid", "3:0x1200"])
        .args(["-mpegts_m2ts_mode", "1", "-f", "mpegts", "-y"])
        .arg(&truehd)
        .status()
        .expect("ffmpeg must be available");
    assert!(status.success(), "ffmpeg failed re-encoding {clip:?}");
    std::fs::rename(&truehd, &clip).unwrap();
    let file_id = movie_file(server, &path).await;
    probe(server, NO_DISCDB, file_id).await;
    (file_id, path)
}

//! A re-import can rewrite an episode at the same path and size. That is only
//! worth telling anyone about when the new copy is damaged.

use crate::common::analyze::*;
use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_media::media_cache::episode_cache::{MediaKind, read_manifest};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

/// The playable fixture, followed by a 9 MiB Matroska Void element so the file
/// is big enough for its content to be sampled.
fn sampleable_mkv() -> Vec<u8> {
    const PADDING: u64 = 9 * 1024 * 1024;
    let mut media = include_bytes!("../fixtures/playback/interlaced.mkv").to_vec();
    media.push(0xEC);
    media.extend_from_slice(&((1u64 << 56) | PADDING).to_be_bytes());
    media.resize(media.len() + PADDING as usize, 0x55);
    media
}

async fn server() -> TestServer {
    let server = TestServer::start_api_only().await;
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "enrichment_enabled": true, "skip_detect_mode": "off" }),
        )
        .await
        .assert_ok();
    // Subscribing creates an agent with every trigger on, corrupt media included.
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/notifications/webpush/subscribe",
            &json!({
                "endpoint": "https://push.example.com/sub/1",
                "p256dh": "test-p256dh",
                "auth": "test-auth"
            }),
        )
        .await
        .assert_status(reqwest::StatusCode::CREATED);
    server
}

async fn analyze(server: &TestServer, file_id: Uuid) -> Value {
    analyzer(server)
        .execute(
            Uuid::now_v7(),
            json!({ "file_id": file_id, "media_type": "episode", "triggered_by": "auto_ingest" }),
            CancellationToken::new(),
        )
        .await
        .unwrap()
}

/// The pass the daily schedule runs.
async fn check(server: &TestServer) -> Value {
    integrity_checker(server)
        .execute(
            Uuid::now_v7(),
            json!({ "stamp_only": true }),
            CancellationToken::new(),
        )
        .await
        .unwrap()
}

async fn queued(server: &TestServer, job_type: &str) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM job_status WHERE job_type = $1")
        .bind(job_type)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn path_of(server: &TestServer, file_id: Uuid) -> PathBuf {
    sqlx::query_scalar::<_, String>("SELECT file_path FROM tv_episode_files WHERE id = $1")
        .bind(file_id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
        .into()
}

/// Rewrite the file as a later import would, with an mtime that cannot collide
/// with the first one.
fn reimport(path: &Path, media: &[u8]) {
    std::fs::write(path, media).unwrap();
    std::fs::File::options()
        .write(true)
        .open(path)
        .unwrap()
        .set_modified(SystemTime::now() + Duration::from_secs(60))
        .unwrap();
}

fn stamp(server: &TestServer, file_id: Uuid) -> (Option<i64>, Option<SystemTime>) {
    let manifest = read_manifest(&server.storage_root(), &MediaKind::TvFile { file_id }).unwrap();
    (
        manifest.input_size_bytes,
        manifest.input_mtime.map(SystemTime::from),
    )
}

#[tokio::test]
async fn reimporting_the_same_episode_refreshes_the_stamp_without_a_decode() {
    let server = server().await;
    let media = sampleable_mkv();
    let file_id = seed_analyzable_episode_from(&server, 0, &media).await;
    let path = path_of(&server, file_id).await;
    analyze(&server, file_id).await;

    reimport(&path, &media);
    let again = analyze(&server, file_id).await;

    assert_eq!(again["status"], "skipped_decode", "{again}");
    let mtime = std::fs::metadata(&path).unwrap().modified().unwrap();
    assert_eq!(
        stamp(&server, file_id),
        (Some(media.len() as i64), Some(mtime))
    );
    assert_eq!(check(&server).await["suspects"], json!([]));
}

#[tokio::test]
async fn a_replaced_episode_is_analyzed_again() {
    let server = server().await;
    let mut media = sampleable_mkv();
    let file_id = seed_analyzable_episode_from(&server, 0, &media).await;
    let path = path_of(&server, file_id).await;
    analyze(&server, file_id).await;

    // An empty Void element: still playable, two bytes longer.
    media.extend_from_slice(&[0xEC, 0x80]);
    reimport(&path, &media);
    let again = analyze(&server, file_id).await;

    assert_ne!(again["status"], "skipped_decode", "{again}");
    assert_eq!(stamp(&server, file_id).0, Some(media.len() as i64));
}

#[tokio::test]
async fn an_intact_rewrite_is_reanalyzed_rather_than_announced() {
    let server = server().await;
    let media = sampleable_mkv();
    let file_id = seed_analyzable_episode_from(&server, 0, &media).await;
    let path = path_of(&server, file_id).await;
    analyze(&server, file_id).await;

    reimport(&path, &media);
    let report = check(&server).await;

    assert_eq!(
        report["suspects"][0]["verdict"], "StampMismatch",
        "{report}"
    );
    assert_eq!(report["reanalyzing"], 1, "{report}");
    assert_eq!(queued(&server, "media_analyze").await, 1);
    assert_eq!(queued(&server, "notification_send").await, 0);
}

#[tokio::test]
async fn a_rewrite_full_of_zeros_is_announced_and_stays_reported() {
    let server = server().await;
    let media = sampleable_mkv();
    let file_id = seed_analyzable_episode_from(&server, 0, &media).await;
    let path = path_of(&server, file_id).await;
    analyze(&server, file_id).await;
    let good = stamp(&server, file_id);

    reimport(&path, &vec![0; media.len()]);
    let report = check(&server).await;

    assert_eq!(
        report["suspects"][0]["verdict"], "ZeroBlocks(12)",
        "{report}"
    );
    assert_eq!(report["reanalyzing"], 0, "{report}");
    assert_eq!(queued(&server, "notification_send").await, 1);

    // Analyzing the damaged copy must not record it as the good one.
    analyze(&server, file_id).await;
    assert_eq!(stamp(&server, file_id), good);
}

use crate::common::analyze::*;
use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use serde_json::{Value, json};
use std::path::Path;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

/// Five 5x5 sprite sheets of 320x180 thumbnails, every one a 2.39 picture in a 16:9 frame.
fn write_letterboxed_trickplay(dir: &Path) {
    std::fs::create_dir_all(dir).unwrap();
    let mut vtt = String::from("WEBVTT\n\n");
    for sheet in 1..=5u32 {
        let img = image::GrayImage::from_fn(1600, 900, |x, y| {
            let y = y % 180;
            image::Luma([if (22..158).contains(&y) {
                60 + ((x + y) % 90) as u8
            } else {
                1
            }])
        });
        img.save(dir.join(format!("sprite_{sheet:03}.jpg")))
            .unwrap();
        for tile in 0..25u32 {
            let i = (sheet - 1) * 25 + tile;
            let stamp = |s: u32| format!("00:{:02}:{:02}.000", s / 60, s % 60);
            vtt.push_str(&format!(
                "{} --> {}\nsprite_{sheet:03}.jpg#xywh={},{},320,180\n\n",
                stamp(i * 5),
                stamp(i * 5 + 5),
                (tile % 5) * 320,
                (tile / 5) * 180
            ));
        }
    }
    std::fs::write(dir.join("thumbnails.vtt"), vtt).unwrap();
}

#[tokio::test]
async fn an_analysed_file_gets_only_the_missing_bar_check_and_its_session_reports_it() {
    let server = TestServer::start_api_only().await;
    let file_id = seed_analyzable_movie(&server, 2).await;
    write_letterboxed_trickplay(&kobbler_media::media_cache::trickplay_dir(
        &server.storage_root(),
        file_id,
    ));

    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "enrichment_enabled": true }),
        )
        .await
        .assert_ok();
    let backfill = analyze_backfill(&server);
    let walked = backfill
        .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
        .await
        .unwrap();
    assert_eq!(
        walked["gaps_enqueued"], 1,
        "an analysed file missing the check is queued for it: {walked}"
    );

    server.process_pending_jobs(&analyzer(&server)).await;

    let again = backfill
        .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
        .await
        .unwrap();
    assert_eq!(
        again["gaps_found"], 0,
        "a checked file is not queued again: {again}"
    );

    let session: Value = server
        .admin_client()
        .post_json(
            "/api/v1/admin/playback/sessions",
            &json!({
                "media_type": "movie",
                "file_id": file_id.to_string(),
                "capabilities": { "video_codecs": ["h264"], "audio_codecs": ["aac"], "containers": ["mkv", "matroska", "webm"] }
            }),
        )
        .await
        .json();
    let picture = &session["picture"];
    let shape = 1920.0 * picture["width"].as_f64().unwrap()
        / (1080.0 * picture["height"].as_f64().unwrap());
    assert!(
        (shape - 2.39).abs() < 0.08,
        "picture {picture} is {shape:.2}:1"
    );
}

async fn disc_session(
    server: &crate::common::server::TestServer,
    file_id: Uuid,
    playlist: i32,
) -> Value {
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/playback/sessions",
            &json!({
                "media_type": "movie",
                "file_id": file_id.to_string(),
                "capabilities": { "video_codecs": ["h264"], "audio_codecs": ["aac", "ac3"], "containers": ["mp4", "mkv", "ts"] },
                "disc_playlist": playlist,
            }),
        )
        .await
        .json()
}

#[tokio::test]
async fn each_extra_on_a_disc_gets_its_own_bars_measured() {
    let server = TestServer::start_api_only().await;
    let (file_id, _) = crate::common::bluray::probed_folder(&server).await;
    sqlx::query("UPDATE movie_files SET media_cache_version = 2 WHERE id = $1")
        .bind(file_id)
        .execute(&server.pool)
        .await
        .unwrap();
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "enrichment_enabled": true }),
        )
        .await
        .assert_ok();

    let backfill = analyze_backfill(&server);
    let walked = backfill
        .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
        .await
        .unwrap();
    assert_eq!(walked["gaps_enqueued"], 1, "{walked}");
    server.process_pending_jobs(&analyzer(&server)).await;

    let again = backfill
        .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
        .await
        .unwrap();
    assert_eq!(
        again["gaps_found"], 0,
        "a measured disc is not queued again: {again}"
    );

    let extra = disc_session(&server, file_id, 250).await;
    let picture = &extra["picture"];
    let close = |key: &str, want: f64| (picture[key].as_f64().unwrap() - want).abs() < 0.03;
    assert!(
        close("x", 0.0)
            && close("y", 12.0 / 90.0)
            && close("width", 1.0)
            && close("height", 66.0 / 90.0),
        "the extra's picture sits between bars 12 of its 90 rows high: {extra}"
    );
    let film = disc_session(&server, file_id, 800).await;
    assert!(
        film.get("picture").is_none(),
        "the film fills its frame: {film}"
    );
}

//! A tune lives exactly as long as it can deliver: a source that gives up or a buffer
//! that cannot be kept going takes the tune and its tuner with it, and nothing joins a
//! dead one.

use std::time::Duration;

use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::common::tuner_rig::*;
use crate::common::*;
use kobbler_app::live_sessions::livetv as live_session;

#[tokio::test]
async fn a_tune_whose_source_gives_up_lets_go_of_the_tuner_and_is_never_rejoined() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.21";
    let signal = fake_device(ip, Signal::None).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();

    let dead = open(&admin, channel).await;
    eventually("the dead tune to free its tuner", 15, || async {
        held_leases(&admin).await == 0
    })
    .await;
    let status = admin
        .get(&format!("/api/v1/admin/livetv/sessions/{dead}/buffer"))
        .await;
    assert_eq!(status.status, StatusCode::BAD_GATEWAY);
    assert_eq!(
        status.json::<Value>()["error"],
        "7 Melbourne has no signal right now (the tuner couldn't lock onto it)"
    );
    let beat = admin
        .post_json(
            &format!("/api/v1/admin/livetv/sessions/{dead}/heartbeat"),
            &json!({}),
        )
        .await;
    assert_eq!(beat.status, StatusCode::BAD_GATEWAY);

    *signal.lock().unwrap() = Signal::Clip;
    let fresh = open(&admin, channel).await;
    eventually("a fresh tune to fill its buffer", 30, || async {
        segments(&admin, &fresh).await > 0
    })
    .await;
    assert_eq!(held_leases(&admin).await, 1);
}

/// Something else on the network can hold the device's tuners, which only the device knows.
#[tokio::test]
async fn a_device_that_says_its_tuners_are_busy_answers_like_a_full_server() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.26";
    fake_device(ip, Signal::Busy).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let (sid, stream) = open_direct(&server, &admin, channel).await;
    let session = format!("/api/v1/admin/livetv/sessions/{sid}");
    let busy = json!({
        "error": "All tuners are in use, so 7 Melbourne couldn't be tuned",
        "code": "tuners_busy",
    });

    // Refused while the tune is still trying, and once it has given up.
    let playlist = admin.get(&format!("{session}/stream.m3u8")).await;
    assert_eq!(playlist.status, StatusCode::CONFLICT);
    assert_eq!(playlist.json::<Value>(), busy);
    let direct = reqwest::get(&stream).await.unwrap();
    assert_eq!(direct.status(), StatusCode::CONFLICT);
    assert_eq!(direct.json::<Value>().await.unwrap(), busy);
    let buffer: Value = admin.get(&format!("{session}/buffer")).await.json();
    assert_eq!(buffer["tune_error"], busy["error"]);
    assert_eq!(buffer["tune_error_code"], busy["code"]);

    eventually("the refused tune to give up", 20, || async {
        held_leases(&admin).await == 0
    })
    .await;
    for resp in [
        admin.get(&format!("{session}/buffer")).await,
        admin.get(&format!("{session}/stream.m3u8")).await,
        admin
            .post_json(&format!("{session}/heartbeat"), &json!({}))
            .await,
    ] {
        assert_eq!(resp.status, StatusCode::CONFLICT);
        assert_eq!(resp.json::<Value>(), busy);
    }

    // With no session behind it the route dials the device itself.
    let token = &server.admin_token;
    let dialled = reqwest::Client::new()
        .get(format!(
            "{}/api/v1/admin/livetv/channels/{channel}/stream.ts",
            server.api_url
        ))
        .bearer_auth(token)
        .send()
        .await
        .unwrap();
    assert_eq!(dialled.status(), StatusCode::CONFLICT);
    assert_eq!(dialled.json::<Value>().await.unwrap(), busy);
}

#[tokio::test]
async fn a_tune_that_lands_mid_audio_frame_fills_its_buffer_without_a_restart() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.31";
    fake_device(ip, Signal::MidFrame).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let sid = open(&admin, channel).await;

    // Dying at the first packet still flushes one segment.
    eventually("segments past the first", 15, || async {
        segments(&admin, &sid).await > 1
    })
    .await;
    let playlist = TestClient::new(&server.api_url)
        .get(&format!("/api/v1/admin/livetv/sessions/{sid}/stream.m3u8"))
        .await;
    playlist.assert_ok();
    assert!(!playlist.text().contains("#EXT-X-DISCONTINUITY"));
}

#[tokio::test]
async fn the_buffer_survives_the_broadcast_timestamps_jumping_back() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.22";
    fake_device(ip, Signal::ClipThenJumpBack).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let sid = open(&admin, channel).await;

    let anon = TestClient::new(&server.api_url);
    eventually("segments from after the jump", 45, || async {
        let resp = anon
            .get(&format!("/api/v1/admin/livetv/sessions/{sid}/stream.m3u8"))
            .await;
        resp.status == StatusCode::OK && resp.text().contains("#EXT-X-DISCONTINUITY")
    })
    .await;
    let status: Value = admin
        .get(&format!("/api/v1/admin/livetv/sessions/{sid}/buffer"))
        .await
        .json();
    assert!(status["tune_error"].is_null(), "{status}");
    assert_eq!(held_leases(&admin).await, 1);
}

#[tokio::test]
async fn an_abandoned_session_is_reaped_and_a_tune_without_sessions_lets_go() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.23";
    fake_device(ip, Signal::Clip).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();

    let abandoned = open(&admin, channel).await;
    assert_eq!(held_leases(&admin).await, 1);
    live_session::sweep_sessions(&server.app_state, Duration::ZERO).await;
    let beat = admin
        .post_json(
            &format!("/api/v1/admin/livetv/sessions/{abandoned}/heartbeat"),
            &json!({}),
        )
        .await;
    assert_eq!(beat.status, StatusCode::NOT_FOUND);
    assert_eq!(held_leases(&admin).await, 0);

    let orphaned = open(&admin, channel).await;
    assert_eq!(held_leases(&admin).await, 1);
    server.app_state.livetv.sessions.remove(&orphaned);
    live_session::sweep_sessions(&server.app_state, Duration::from_secs(3600)).await;
    assert_eq!(held_leases(&admin).await, 0);
}

fn direct_caps() -> Value {
    json!({
        "video_codecs": ["h264"],
        "audio_codecs": ["mp2"],
        "containers": ["ts"],
        "supports_interlaced": true
    })
}

async fn open_direct(server: &TestServer, client: &TestClient, channel: Uuid) -> (String, String) {
    let resp = client
        .post_json(
            "/api/v1/admin/livetv/sessions",
            &json!({ "channel_id": channel, "capabilities": direct_caps() }),
        )
        .await;
    resp.assert_ok();
    let body: Value = resp.json();
    let url = body["direct_url"]
        .as_str()
        .expect("a direct stream")
        .to_string();
    (
        body["session_id"].as_str().unwrap().to_string(),
        format!("{}{url}", server.api_url),
    )
}

async fn switch_direct(client: &TestClient, sid: &str, channel: Uuid) {
    client
        .post_json(
            &format!("/api/v1/admin/livetv/sessions/{sid}/channel"),
            &json!({ "channel_id": channel, "capabilities": direct_caps() }),
        )
        .await
        .assert_ok();
}

async fn first_bytes(url: &str, at_least: usize) -> (reqwest::Response, Vec<u8>) {
    let mut resp = reqwest::get(url).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let mut got = Vec::new();
    while got.len() < at_least {
        let chunk = tokio::time::timeout(Duration::from_secs(10), resp.chunk())
            .await
            .expect("the stream went quiet")
            .unwrap()
            .expect("the stream ended");
        got.extend_from_slice(&chunk);
    }
    (resp, got)
}

fn ts_pid(packet: &[u8]) -> u16 {
    (u16::from(packet[1] & 0x1f) << 8) | u16::from(packet[2])
}

fn ts_random_access(packet: &[u8]) -> bool {
    packet[3] & 0x20 != 0 && packet[4] > 0 && packet[5] & 0x40 != 0
}

/// The player stops the old channel only once the switch has answered. Ending that stream
/// as the switch answered meant the stop landed on a stream ending under it, and libVLC's
/// stop hung there — a channel change that took fifteen seconds.
#[tokio::test]
async fn a_switch_leaves_the_old_channel_streaming_to_the_viewer_still_reading_it() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.24";
    fake_device(ip, Signal::Broadcast).await;
    let channels = channels_on(&server, ip, &[7, 9]).await;
    let admin = server.admin_client();
    let (sid, url) = open_direct(&server, &admin, channels[0]).await;
    let (mut old, _) = first_bytes(&url, 1).await;

    switch_direct(&admin, &sid, channels[1]).await;

    let deadline = tokio::time::Instant::now() + Duration::from_millis(1500);
    let mut after = 0;
    while let Ok(chunk) = tokio::time::timeout_at(deadline, old.chunk()).await {
        match chunk {
            Ok(Some(_)) => after += 1,
            _ => panic!("the old channel ended under the viewer after {after} chunks"),
        }
    }
    assert!(after > 0, "the old channel stopped flowing");
}

/// A join lands somewhere in a GOP, and the decoder can do nothing until the next
/// keyframe — up to a second of a frozen channel. The tune keeps the stream since its
/// latest keyframe, with the tables a demuxer needs first.
#[tokio::test]
async fn a_viewer_joining_a_running_tune_starts_on_its_latest_keyframe() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.25";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let (_, url) = open_direct(&server, &admin, channel).await;
    let (_first, _) = first_bytes(&url, 8192).await;

    let (_, second) = open_direct(&server, &admin, channel).await;
    let (_, joined) = first_bytes(&second, 3 * 188).await;

    let packets: Vec<&[u8]> = joined.chunks(188).take(3).collect();
    assert!(packets.iter().all(|p| p[0] == 0x47), "not packet aligned");
    assert_eq!(ts_pid(packets[0]), 0, "no PAT first");
    assert_eq!(ts_pid(packets[1]), 4096, "no PMT second");
    assert_eq!(ts_pid(packets[2]), 256, "not the video next");
    assert!(ts_random_access(packets[2]), "not a keyframe");
}

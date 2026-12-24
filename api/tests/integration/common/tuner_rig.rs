//! The device is faked on port 5004 of a loopback alias, where the real one serves its
//! streams, one alias per test so they can run side by side. `clip.ts` is six seconds of
//! testsrc2 + sine as H.264/MP2 in MPEG-TS, served twice in a row for a timestamp jump.

use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use axum::extract::State;
use axum::response::IntoResponse;
use bytes::Bytes;
use futures_util::StreamExt;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

use super::*;
use kobbler_db::repositories::{livetv_channels, livetv_tuners};

const CLIP: &[u8] = include_bytes!("../../fixtures/livetv/clip.ts");
/// Two minutes of the clip with timestamps that only go forward.
pub static LOOPED_CLIP: LazyLock<Vec<u8>> = LazyLock::new(|| {
    let clip = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/livetv/clip.ts");
    let looped = std::process::Command::new("ffmpeg")
        .args(["-v", "error", "-stream_loop", "19", "-i", clip])
        .args(["-c", "copy", "-f", "mpegts", "-"])
        .output()
        .expect("ffmpeg");
    assert!(looped.status.success());
    looped.stdout
});
/// Six seconds of H.264/AC-3 whose audio frames straddle PES packets, so a tune opens
/// with half a frame and the demuxer timestamps the two after it alike.
const MID_FRAME: &[u8] = include_bytes!("../../fixtures/livetv/mid_frame.ts");

#[derive(Clone, Copy, PartialEq)]
pub enum Signal {
    None,
    Busy,
    Clip,
    ClipThenJumpBack,
    MidFrame,
    Broadcast,
}

async fn serve(State(signal): State<Arc<Mutex<Signal>>>) -> axum::response::Response {
    let signal = *signal.lock().unwrap();
    if signal == Signal::Broadcast {
        let paced =
            futures_util::stream::iter(LOOPED_CLIP.chunks(8192).cycle()).then(|c| async move {
                tokio::time::sleep(Duration::from_millis(230)).await;
                Ok::<_, std::io::Error>(Bytes::from_static(c))
            });
        return axum::body::Body::from_stream(paced).into_response();
    }
    if signal == Signal::Busy {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            [("X-HDHomeRun-Error", "805 All Tuners In Use")],
        )
            .into_response();
    }
    if signal == Signal::None {
        // The real device takes ~10 s to give up on a mux.
        tokio::time::sleep(Duration::from_millis(500)).await;
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            [("X-HDHomeRun-Error", "807 No Video Data")],
        )
            .into_response();
    }
    let clip = if signal == Signal::MidFrame {
        MID_FRAME
    } else {
        CLIP
    };
    let first = futures_util::stream::iter(
        clip.chunks(8192)
            .map(|c| Ok::<_, std::io::Error>(Bytes::copy_from_slice(c)))
            .collect::<Vec<_>>(),
    );
    let again = futures_util::stream::iter(
        CLIP.chunks(8192)
            .map(Bytes::copy_from_slice)
            .collect::<Vec<_>>(),
    )
    .then(|c| async move {
        tokio::time::sleep(Duration::from_millis(230)).await;
        Ok::<_, std::io::Error>(c)
    });
    let body = if signal == Signal::ClipThenJumpBack {
        first
            .chain(again)
            .chain(futures_util::stream::pending())
            .boxed()
    } else {
        first.chain(futures_util::stream::pending()).boxed()
    };
    axum::body::Body::from_stream(body).into_response()
}

pub async fn fake_device(ip: &str, signal: Signal) -> Arc<Mutex<Signal>> {
    let state = Arc::new(Mutex::new(signal));
    let listener = tokio::net::TcpListener::bind((ip, 5004)).await.unwrap();
    let app = axum::Router::new()
        .route("/auto/{channel}", axum::routing::get(serve))
        .with_state(state.clone());
    tokio::spawn(async move { axum::serve(listener, app).await });
    state
}

pub async fn channel_on(server: &TestServer, ip: &str) -> Uuid {
    channels_on(server, ip, &[7]).await[0]
}

pub async fn channels_on(server: &TestServer, ip: &str, lcns: &[i32]) -> Vec<Uuid> {
    let tuner = livetv_tuners::upsert(
        &server.pool,
        livetv_tuners::CreateTuner {
            device_id: format!("FAKE-{ip}"),
            friendly_name: "Fake".to_string(),
            model_number: None,
            firmware_version: None,
            base_url: format!("http://{ip}"),
            device_auth: None,
            tuner_count: 2,
        },
    )
    .await
    .unwrap()
    .id;
    let mut channels = Vec::new();
    for &lcn in lcns {
        let name = if lcn == 7 {
            "7 Melbourne".to_string()
        } else {
            format!("Channel {lcn}")
        };
        let row = livetv_channels::upsert_scan(
            &server.pool,
            livetv_channels::UpsertScanChannel {
                tuner_id: tuner,
                lcn: Some(lcn),
                scan_name: Some(name),
                frequency: 177_500_000 + lcn as i64,
                program_number: 1786 + lcn,
                onid: None,
                tsid: None,
                modulation: None,
                video_codec: Some("H264".to_string()),
                audio_codec: Some("MPEG".to_string()),
                hd: false,
                signal_strength: Some(100),
                signal_quality: Some(100),
                initial_kind: "tv".to_string(),
                initial_enabled: true,
            },
        )
        .await
        .unwrap();
        channels.push(row.0.id);
    }
    channels
}

pub async fn open(client: &TestClient, channel: Uuid) -> String {
    let resp = client
        .post_json(
            "/api/v1/admin/livetv/sessions",
            &json!({ "channel_id": channel, "capabilities": {
                "video_codecs": ["h264"], "audio_codecs": ["aac"], "containers": ["mp4"]
            } }),
        )
        .await;
    resp.assert_ok();
    resp.json::<Value>()["session_id"]
        .as_str()
        .unwrap()
        .to_string()
}

pub async fn eventually<F, Fut>(what: &str, secs: u64, mut check: F)
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = bool>,
{
    let deadline = std::time::Instant::now() + Duration::from_secs(secs);
    while std::time::Instant::now() < deadline {
        if check().await {
            return;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    panic!("timed out waiting for {what}");
}

/// Held means a lease with no expiry: a tuner nobody can take.
pub async fn held_leases(client: &TestClient) -> usize {
    let leases: Value = client.get("/api/v1/admin/livetv/leases").await.json();
    leases["items"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|l| l["expires_at"].is_null())
        .count()
}

pub async fn segments(client: &TestClient, sid: &str) -> i64 {
    let resp = client
        .get(&format!("/api/v1/admin/livetv/sessions/{sid}/buffer"))
        .await;
    if resp.status != StatusCode::OK {
        return -1;
    }
    resp.json::<Value>()["segments"].as_i64().unwrap_or(0)
}

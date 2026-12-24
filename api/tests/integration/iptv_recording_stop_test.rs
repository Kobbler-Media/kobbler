//! Stopping an IPTV recording by hand: what was captured is kept, whichever way it was
//! being captured.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::Duration;

use axum::extract::{Request, State};
use axum::response::IntoResponse;
use bytes::Bytes;
use futures_util::StreamExt;
use reqwest::StatusCode;
use serde_json::{Value, json};
use time::OffsetDateTime;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::common::iptv_rig::{Source, add_source};
use crate::common::*;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::iptv_recordings;
use kobbler_jobs::handlers::iptv_record::IptvRecordHandler;

/// ffmpeg reads up to 7 s of a transport stream before it opens the output.
static STREAM: LazyLock<Vec<u8>> = LazyLock::new(|| {
    let clip = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/livetv/clip.ts");
    let looped = std::process::Command::new("ffmpeg")
        .args(["-v", "error", "-stream_loop", "19", "-i", clip])
        .args(["-c", "copy", "-f", "mpegts", "-"])
        .output()
        .expect("ffmpeg");
    assert!(looped.status.success());
    looped.stdout
});

#[derive(Default)]
struct Provider {
    live_refused: AtomicBool,
    dialled: AtomicUsize,
}

/// Enough at once to find the streams in, then a trickle, as a live channel sends it.
async fn serve(State(provider): State<Arc<Provider>>, req: Request) -> axum::response::Response {
    provider.dialled.fetch_add(1, Ordering::SeqCst);
    if req.uri().path().starts_with("/live/") && provider.live_refused.load(Ordering::SeqCst) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let (head, rest) = STREAM.split_at(STREAM.len() / 10);
    let trickle = futures_util::stream::iter(rest.chunks(16384)).then(|c| async move {
        tokio::time::sleep(Duration::from_millis(250)).await;
        Ok::<_, std::io::Error>(Bytes::from_static(c))
    });
    let head = futures_util::stream::once(async move { Ok(Bytes::from_static(head)) });
    axum::body::Body::from_stream(head.chain(trickle)).into_response()
}

struct Capture {
    server: TestServer,
    provider: Arc<Provider>,
    recording: Uuid,
    storage: tempfile::TempDir,
    job: tokio::task::JoinHandle<JobResult<Value>>,
}

impl Capture {
    /// A recording an hour from its end, already writing its file.
    async fn running(live_refused: bool) -> Self {
        let server = TestServer::start_api_only().await;
        let provider = Arc::new(Provider {
            live_refused: AtomicBool::new(live_refused),
            ..Default::default()
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let app = axum::Router::new()
            .fallback(serve)
            .with_state(provider.clone());
        tokio::spawn(async move { axum::serve(listener, app).await });

        let channel = make_channel(&server).await;
        for stream in [1, 2] {
            let source = Source {
                stream,
                metadata: Some(json!({ "tv_archive": "1" })),
                ..Default::default()
            };
            add_source(&server, channel, &url, source).await;
        }
        let recording = schedule(&server, channel, -10).await;
        let storage = tempfile::tempdir().unwrap();
        let handler = IptvRecordHandler::new(
            server.pool.clone(),
            storage.path().to_string_lossy().to_string(),
        );
        let job = tokio::spawn(async move {
            handler
                .execute(
                    Uuid::new_v4(),
                    json!({ "recording_id": recording }),
                    CancellationToken::new(),
                )
                .await
        });
        let capture = Self {
            server,
            provider,
            recording,
            storage,
            job,
        };
        let deadline = std::time::Instant::now() + Duration::from_secs(60);
        while !capture.file().exists() {
            assert!(std::time::Instant::now() < deadline, "nothing was captured");
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        // The file is opened a moment before the first frame reaches the encoder.
        tokio::time::sleep(Duration::from_secs(2)).await;
        assert!(!capture.job.is_finished(), "the capture ended by itself");
        capture
    }

    fn file(&self) -> std::path::PathBuf {
        self.storage
            .path()
            .join("iptv_recordings")
            .join(format!("{}.mp4", self.recording))
    }

    fn path(&self) -> String {
        format!("/api/v1/admin/iptv/recordings/{}", self.recording)
    }
}

async fn finished(job: tokio::task::JoinHandle<JobResult<Value>>) -> JobResult<Value> {
    tokio::time::timeout(Duration::from_secs(30), job)
        .await
        .expect("the capture ran on after the recording was stopped")
        .unwrap()
}

async fn make_channel(server: &TestServer) -> Uuid {
    sqlx::query_scalar(
        "INSERT INTO iptv_channels (id, name, normalized_name) VALUES ($1, 'Stop', 'stop') RETURNING id",
    )
    .bind(Uuid::new_v4())
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

async fn schedule(server: &TestServer, channel: Uuid, start_in_secs: i64) -> Uuid {
    let start = OffsetDateTime::now_utc() + time::Duration::seconds(start_in_secs);
    iptv_recordings::create(
        &server.pool,
        iptv_recordings::CreateRecording {
            channel_id: channel,
            epg_id: None,
            title: "Stopped".into(),
            start_time: start,
            end_time: start + time::Duration::hours(1),
            pre_padding_secs: Some(0),
            post_padding_secs: Some(0),
        },
    )
    .await
    .unwrap()
    .id
}

async fn row(server: &TestServer, id: Uuid) -> Value {
    let rows: Vec<Value> = server
        .admin_client()
        .get("/api/v1/admin/iptv/recordings")
        .await
        .json();
    rows.into_iter().find(|r| r["id"] == json!(id)).unwrap()
}

#[tokio::test]
async fn stopping_a_capture_keeps_what_was_recorded() {
    for from_catchup in [false, true] {
        let mut capture = Capture::running(from_catchup).await;
        let dialled = capture.provider.dialled.load(Ordering::SeqCst);
        let contributor = create_user_client(&capture.server, "c@test.com", "contributor").await;
        let stopped: Value = contributor
            .post(&format!("{}/stop", capture.path()))
            .await
            .assert_ok()
            .json();
        assert_eq!(stopped["id"], json!(capture.recording));
        assert_eq!(stopped["status"], "completed");

        let job = std::mem::replace(&mut capture.job, tokio::spawn(async { Ok(Value::Null) }));
        let result = finished(job).await.unwrap();
        assert_eq!(result["catchup"], from_catchup, "{result}");
        assert_eq!(
            capture.provider.dialled.load(Ordering::SeqCst),
            dialled,
            "a stopped capture went on to another source"
        );
        let kept = row(&capture.server, capture.recording).await;
        assert_eq!(kept["status"], "completed", "{kept}");
        assert_eq!(kept["error_message"], json!(null));
        assert_eq!(kept["file_path"], json!(capture.file()));
        assert!(kept["file_size_bytes"].as_i64().unwrap() > 0, "{kept}");
        assert!(kept["duration_seconds"].as_f64().unwrap() > 0.0, "{kept}");
        contributor
            .get(&format!("{}/stream", capture.path()))
            .await
            .assert_ok();
        let unhealthy: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM iptv_sources WHERE health_score < 1 AND remote_stream_id = 2",
        )
        .fetch_one(&capture.server.pool)
        .await
        .unwrap();
        assert_eq!(unhealthy, i64::from(from_catchup));
    }
}

#[tokio::test]
async fn deleting_a_capture_ends_it_and_leaves_no_file() {
    let capture = Capture::running(false).await;
    capture
        .server
        .admin_client()
        .delete(&capture.path())
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let file = capture.file();
    let _ = finished(capture.job).await;
    let left: Vec<_> = std::fs::read_dir(file.parent().unwrap())
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert!(left.is_empty(), "{left:?}");
}

#[tokio::test]
async fn stopping_answers_like_the_antenna_does_for_every_other_state() {
    let server = TestServer::start_api_only().await;
    let contributor = create_user_client(&server, "c@test.com", "contributor").await;
    let viewer = create_user_client(&server, "v@test.com", "viewer").await;
    let channel = make_channel(&server).await;
    let path = |id: Uuid| format!("/api/v1/admin/iptv/recordings/{id}/stop");

    for (before, after) in [
        ("scheduled", "cancelled"),
        ("completed", "completed"),
        ("failed", "failed"),
        ("cancelled", "cancelled"),
    ] {
        let id = schedule(&server, channel, 60).await;
        iptv_recordings::update_status(&server.pool, id, before, None, None, None)
            .await
            .unwrap();
        viewer
            .post(&path(id))
            .await
            .assert_status(StatusCode::FORBIDDEN);
        let stopped: Value = contributor.post(&path(id)).await.assert_ok().json();
        assert_eq!(stopped["status"], after);
        assert_eq!(row(&server, id).await["status"], after);
    }
    let due = iptv_recordings::list_due(
        &server.pool,
        OffsetDateTime::now_utc(),
        Duration::from_secs(120),
    )
    .await
    .unwrap();
    assert!(due.is_empty(), "a cancelled recording was still due");

    contributor
        .post(&path(Uuid::new_v4()))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

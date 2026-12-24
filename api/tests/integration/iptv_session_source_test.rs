//! What an IPTV session says it is playing, and that a dropped direct stream comes back on
//! it: started, joined and pinned to a source.

use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::path_regex;
use wiremock::{Mock, MockServer, ResponseTemplate};

use crate::common::iptv_rig::{Source, add_source, iptv_channel};
use crate::common::*;

const CLIP: &[u8] = include_bytes!("../fixtures/livetv/clip.ts");

async fn open(client: &TestClient, channel: Uuid, source: Option<Uuid>) -> Value {
    let mut body = json!({ "channel_id": channel, "capabilities": {
        "video_codecs": ["h264"],
        "audio_codecs": ["mp2"],
        "containers": ["ts", "mpegts"],
        "supports_interlaced": true
    } });
    if let Some(source) = source {
        body["source_id"] = json!(source);
    }
    client
        .post_json("/api/v1/admin/iptv/sessions", &body)
        .await
        .assert_ok()
        .json()
}

#[tokio::test]
async fn a_session_names_its_source_however_it_was_opened() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let provider = MockServer::start().await;
    let channel = iptv_channel(&server, &provider, CLIP).await;
    let second = add_source(
        &server,
        channel,
        &provider.uri(),
        Source {
            stream: 2,
            name: "TNT Sports 2 HD",
            quality: Some("720p"),
            metadata: Some(json!({ "tv_archive": "1", "tv_archive_duration": "2" })),
        },
    )
    .await;
    sqlx::query("UPDATE iptv_sources SET health_score = 0.92, priority = 90 WHERE id = $1")
        .bind(second)
        .execute(&server.pool)
        .await
        .unwrap();
    let sources: Value = client
        .get(&format!("/api/v1/admin/iptv/channels/{channel}/sources"))
        .await
        .json();
    let named = |i: usize| {
        let s = &sources[i];
        json!({
            "id": s["id"],
            "provider_name": s["provider_name"],
            "name": s["name"],
            "quality": s["quality"],
            "health_score": s["health_score"],
        })
    };
    assert_eq!(named(1)["id"], json!(second));
    assert_eq!(named(1)["health_score"], 92);

    let started = open(&client, channel, None).await;
    assert_eq!(started["source"], named(0));
    assert_eq!(started["source_count"], 2);
    assert_eq!(started["has_catchup"], true);
    assert_eq!(started["catchup_days"], 2);
    assert_eq!(started["now"], json!(null));
    assert_eq!(started["next"], json!(null));

    let hour = time::Duration::hours(1);
    let now = time::OffsetDateTime::now_utc();
    for (title, start) in [("On now", now - hour / 2), ("Up next", now + hour / 2)] {
        sqlx::query("INSERT INTO iptv_epg (id, channel_id, title, start_time, stop_time, categories) VALUES ($1, $2, $3, $4, $5, '{}'::text[])")
            .bind(Uuid::new_v4())
            .bind(channel)
            .bind(title)
            .bind(start)
            .bind(start + hour)
            .execute(&server.pool)
            .await
            .unwrap();
    }
    let joined = open(&client, channel, None).await;
    assert_eq!(joined["session_id"], started["session_id"]);
    assert_eq!(joined["source"], named(0));
    assert_eq!(joined["now"]["title"], "On now");
    assert_eq!(joined["next"]["title"], "Up next");

    let pinned = open(&client, channel, Some(second)).await;
    assert_ne!(pinned["session_id"], started["session_id"]);
    assert_eq!(pinned["source"], named(1));

    // A source the next sync dropped is not a reason to refuse the session on it.
    sqlx::query("DELETE FROM iptv_sources WHERE id <> $1 AND channel_id = $2")
        .bind(second)
        .bind(channel)
        .execute(&server.pool)
        .await
        .unwrap();
    server
        .app_state
        .playback_sessions
        .retain(|id, _| json!(id) == started["session_id"]);
    let orphaned = open(&client, channel, None).await;
    assert_eq!(orphaned["session_id"], started["session_id"]);
    assert_eq!(orphaned["source"], json!(null));
    assert_eq!(orphaned["source_count"], 1);
}

/// A channel with streams 1 and 2 on one server, stream 1 the channel's default.
async fn two_streams(server: &TestServer, provider: &MockServer) -> (Uuid, Uuid) {
    let channel = iptv_channel(server, provider, CLIP).await;
    let second = add_source(
        server,
        channel,
        &provider.uri(),
        Source {
            stream: 2,
            ..Default::default()
        },
    )
    .await;
    sqlx::query("UPDATE iptv_sources SET priority = 90 WHERE id = $1")
        .bind(second)
        .execute(&server.pool)
        .await
        .unwrap();
    (channel, second)
}

/// Plays the session's direct URL and says which streams the provider was asked for.
async fn play(client: &TestClient, provider: &MockServer, session: &Value) -> (StatusCode, String) {
    let before = provider.received_requests().await.unwrap().len();
    let status = client
        .get(session["direct_url"].as_str().expect("a direct stream"))
        .await
        .status;
    let dialled = provider.received_requests().await.unwrap()[before..]
        .iter()
        .map(|r| r.url.path().rsplit('/').next().unwrap().to_string())
        .collect::<Vec<_>>()
        .join(" ");
    (status, dialled)
}

const OK: StatusCode = StatusCode::OK;

#[tokio::test]
async fn a_direct_stream_reconnects_to_the_source_its_session_is_on() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let provider = MockServer::start().await;
    let (channel, second) = two_streams(&server, &provider).await;
    let reconnected = |stream: i64| (OK, format!("{stream}.ts"));

    let started = open(&client, channel, None).await;
    let pinned = open(&client, channel, Some(second)).await;
    // Each session holds the stream it was probed on, so the first play dials nothing.
    for session in [&started, &pinned] {
        assert_eq!(play(&client, &provider, session).await, (OK, String::new()));
    }
    assert_eq!(play(&client, &provider, &started).await, reconnected(1));
    assert_eq!(play(&client, &provider, &pinned).await, reconnected(2));

    // Reopening without naming a source comes back to the viewer's latest session, and so
    // to the source they last chose.
    let rejoined = open(&client, channel, None).await;
    assert_eq!(rejoined["session_id"], pinned["session_id"]);
    assert_eq!(play(&client, &provider, &rejoined).await, reconnected(2));

    // The reaper can take a session while a client is still away.
    server.app_state.playback_sessions.clear();
    assert_eq!(play(&client, &provider, &pinned).await, reconnected(2));
}

#[tokio::test]
async fn only_a_session_nobody_pinned_moves_off_a_source_that_fails() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let refuse = |stream: i64| {
        Mock::given(path_regex(format!("/live/.*/{stream}\\.ts$")))
            .respond_with(ResponseTemplate::new(503))
            .with_priority(1)
    };

    let provider = MockServer::start().await;
    let (channel, second) = two_streams(&server, &provider).await;
    let pinned = open(&client, channel, Some(second)).await;
    play(&client, &provider, &pinned).await;
    refuse(2).mount(&provider).await;
    let (status, dialled) = play(&client, &provider, &pinned).await;
    assert_eq!((status.is_success(), dialled.as_str()), (false, "2.ts"));

    let provider = MockServer::start().await;
    let (channel, second) = two_streams(&server, &provider).await;
    let started = open(&client, channel, None).await;
    play(&client, &provider, &started).await;
    refuse(1).mount(&provider).await;
    assert_eq!(
        play(&client, &provider, &started).await,
        (OK, "1.ts 2.ts".to_string())
    );
    assert_eq!(
        play(&client, &provider, &started).await,
        (OK, "2.ts".to_string())
    );
    let joined = open(&client, channel, None).await;
    assert_eq!(joined["session_id"], started["session_id"]);
    assert_eq!(joined["source"]["id"], json!(second));
}

#[tokio::test]
async fn a_session_is_in_use_for_as_long_as_its_stream_is_read() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let provider = MockServer::start().await;
    let (channel, _) = two_streams(&server, &provider).await;
    let session = open(&client, channel, None).await;
    let id: Uuid = session["session_id"].as_str().unwrap().parse().unwrap();
    let sessions = &server.app_state.playback_sessions;
    let hour = std::time::Duration::from_secs(3600);

    // The held stream first, then one dialled again.
    for _ in 0..2 {
        sessions.get_mut(&id).unwrap().last_activity = std::time::Instant::now() - hour;
        play(&client, &provider, &session).await;
        assert!(!sessions.get(&id).unwrap().is_expired(hour / 2));
    }
}

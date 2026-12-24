//! What an IPTV session says it is playing: started, joined and pinned to a source.

use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::MockServer;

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
        &provider,
        Source {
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

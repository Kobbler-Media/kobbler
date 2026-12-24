//! Record from the player: the live buffer becomes the recording while it runs, and goes
//! back to being a buffer when it ends.

use std::time::Duration;

use reqwest::StatusCode;
use serde_json::{Value, json};
use time::OffsetDateTime;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::chatbot_livetv_test::{auth, call, session};
use crate::common::tuner_rig::*;
use crate::common::*;
use kobbler_app::live_sessions::{livetv as live_session, livetv_recording};
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::{livetv_guide, livetv_recordings};
use kobbler_jobs::handlers::livetv_record::LivetvRecordHandler;
use kobbler_livetv::livetv::tuner_lease;

async fn on_air(server: &TestServer, channel: Uuid, ends_in_secs: i64) -> Uuid {
    let now = OffsetDateTime::now_utc();
    livetv_guide::upsert(
        &server.pool,
        livetv_guide::UpsertGuideEntry {
            channel_id: channel,
            start_time: now - time::Duration::minutes(5),
            end_time: now + time::Duration::seconds(ends_in_secs),
            title: "On now".to_string(),
            episode_number: None,
            episode_title: None,
            synopsis: None,
            original_airdate: None,
            series_id: Some("SHOW".to_string()),
            genres: vec![],
            image_url: None,
            poster_url: None,
            is_first: false,
            episode_key: Some("SHOW|1".to_string()),
            episode_key_kind: Some("episode".to_string()),
        },
    )
    .await
    .unwrap()
}

async fn watching(client: &TestClient, channel: Uuid) -> String {
    let sid = open(client, channel).await;
    eventually("the buffer to fill", 40, || async {
        segments(client, &sid).await > 1
    })
    .await;
    sid
}

async fn record(client: &TestClient, sid: &str, guide: Uuid) -> Value {
    client
        .post_json(
            &format!("/api/v1/admin/livetv/sessions/{sid}/record"),
            &json!({ "mode": "programme", "guide_id": guide }),
        )
        .await
        .assert_ok()
        .json()
}

async fn stop(client: &TestClient, id: &str) -> Value {
    client
        .post(&format!("/api/v1/admin/livetv/recordings/{id}/stop"))
        .await
        .assert_ok()
        .json()
}

async fn close(client: &TestClient, sid: &str) {
    client
        .delete(&format!("/api/v1/admin/livetv/sessions/{sid}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);
}

async fn leases(client: &TestClient) -> Vec<Value> {
    let body: Value = client.get("/api/v1/admin/livetv/leases").await.json();
    body["items"].as_array().unwrap().clone()
}

async fn buffer(client: &TestClient, sid: &str) -> Value {
    client
        .get(&format!("/api/v1/admin/livetv/sessions/{sid}/buffer"))
        .await
        .assert_ok()
        .json()
}

async fn row(server: &TestServer, id: &str) -> livetv_recordings::RecordingRow {
    livetv_recordings::get_by_id(&server.pool, id.parse().unwrap())
        .await
        .unwrap()
        .expect("the recording")
}

/// How long the recording plays for, having fetched every file its playlist names.
async fn played_seconds(client: &TestClient, id: &str) -> f64 {
    let base = format!("/api/v1/admin/livetv/recordings/{id}");
    let playlist = client
        .get(&format!("{base}/stream.m3u8"))
        .await
        .assert_ok()
        .text();
    for line in playlist.lines().filter(|l| l.contains("segments/")) {
        let file = line
            .trim_start_matches("#EXT-X-MAP:URI=\"")
            .trim_end_matches('"');
        client.get(&format!("{base}/{file}")).await.assert_ok();
    }
    let playback: Value = client
        .get(&format!("{base}/playback"))
        .await
        .assert_ok()
        .json();
    playback["duration_seconds"].as_f64().unwrap()
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum End {
    Stop,
    Chat,
    Schedule,
    Delete,
    DeleteTuner,
}

impl End {
    async fn happen(self, server: &TestServer, recording: &Value) {
        let admin = server.admin_client();
        let id = recording["id"].as_str().unwrap();
        match self {
            Self::Stop => assert_eq!(stop(&admin, id).await["status"], "completed"),
            Self::Chat => {
                let state = &server.app_state;
                let user = create_user_with_role(server, "chat@test.com", "admin").await;
                let chat = session(state, user).await;
                let said = call(
                    state,
                    &auth(user, "admin"),
                    chat,
                    "livetv_cancel",
                    json!({ "recording_id": id }),
                )
                .await;
                assert_eq!(said.observation["cancelled"], true, "{}", said.observation);
            }
            Self::Schedule => {
                livetv_recording::sweep(&server.app_state).await;
                assert_eq!(row(server, id).await.status, "recording", "ended early");
                let end = row(server, id).await.scheduled_end;
                let left = (end - OffsetDateTime::now_utc()).unsigned_abs();
                tokio::time::sleep(left + Duration::from_millis(50)).await;
                livetv_recording::sweep(&server.app_state).await;
            }
            Self::Delete => {
                admin
                    .delete(&format!("/api/v1/admin/livetv/recordings/{id}"))
                    .await
                    .assert_status(StatusCode::NO_CONTENT);
            }
            Self::DeleteTuner => {
                let tuner = leases(&admin).await[0]["tuner_id"].clone();
                admin
                    .delete(&format!(
                        "/api/v1/admin/livetv/tuners/{}?force=true",
                        tuner.as_str().unwrap()
                    ))
                    .await
                    .assert_status(StatusCode::NO_CONTENT);
            }
        }
    }

    fn keeps_the_recording(self) -> bool {
        !matches!(self, Self::Delete | Self::DeleteTuner)
    }
}

async fn every_way_a_recording_ends(ip: &str, attached: bool) {
    let ends = [
        End::Stop,
        End::Chat,
        End::Schedule,
        End::Delete,
        End::DeleteTuner,
    ];
    let server = TestServer::start_api_only().await;
    fake_device(ip, Signal::Broadcast).await;
    let channels = channels_on(&server, ip, &[7, 8, 9, 10, 11]).await;
    let admin = server.admin_client();

    for (end, channel) in ends.into_iter().zip(channels) {
        let sid = watching(&admin, channel).await;
        let guide = on_air(&server, channel, 8).await;
        let recording = record(&admin, &sid, guide).await;
        let id = recording["id"].as_str().unwrap();
        let buffer_dir = std::path::PathBuf::from(recording["output_dir"].as_str().unwrap());
        if !attached {
            close(&admin, &sid).await;
        }
        let held = leases(&admin).await;
        assert_eq!(held.len(), 1, "{end:?}: {held:?}");
        assert_eq!(held[0]["holder_kind"], "recording");

        end.happen(&server, &recording).await;

        let held = leases(&admin).await;
        if attached {
            assert_eq!(held.len(), 1, "{end:?}: {held:?}");
            assert_eq!(held[0]["holder_kind"], "viewer", "{end:?}");
            assert_eq!(held[0]["recording_id"], json!(null), "{end:?}");
            let had = segments(&admin, &sid).await;
            eventually("the viewer's buffer to keep growing", 15, || async {
                segments(&admin, &sid).await > had + 1
            })
            .await;
            assert_eq!(buffer(&admin, &sid).await["recording_id"], json!(null));
        } else {
            assert_eq!(held, Vec::<Value>::new(), "{end:?} left the tuner held");
        }
        assert!(
            server
                .app_state
                .livetv
                .tunes
                .iter()
                .all(|t| t.recording.is_none())
        );

        if end.keeps_the_recording() {
            let ended = row(&server, id).await;
            assert_eq!(ended.status, "completed", "{end:?}");
            let length = played_seconds(&admin, id).await;
            assert!(length > 1.0, "{end:?}: {length}");
            let recorded =
                (ended.actual_end.unwrap() - ended.actual_start.unwrap()).as_seconds_f64();
            assert!(length < recorded + 2.0, "{end:?}: {length} of {recorded}");
            assert_eq!(ended.duration_seconds, Some(length), "{end:?}");
        }
        if attached {
            // Gone from the tuner already when the tuner itself was deleted.
            let _ = admin
                .delete(&format!("/api/v1/admin/livetv/sessions/{sid}"))
                .await;
        }
        eventually("the live buffer to be cleaned up", 15, || async {
            !buffer_dir.exists()
        })
        .await;
        if end.keeps_the_recording() {
            played_seconds(&admin, id).await;
        } else {
            assert!(
                !buffer_dir.with_file_name(id).exists(),
                "{end:?} left files"
            );
        }
        // A viewer's lease lingers for a flick back to the channel.
        eventually("the viewer's lease to go", 15, || async {
            server.app_state.livetv.leases.reap_expired();
            leases(&admin).await.is_empty()
        })
        .await;
    }
}

#[tokio::test]
async fn a_recording_that_ends_with_nobody_watching_lets_go_of_the_tuner() {
    every_way_a_recording_ends("127.0.0.41", false).await;
}

#[tokio::test]
async fn a_recording_that_ends_under_a_viewer_hands_them_the_tuner_back() {
    every_way_a_recording_ends("127.0.0.42", true).await;
}

#[tokio::test]
async fn a_finished_recording_keeps_its_length_and_files_whatever_the_buffer_does() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.43";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let sid = watching(&admin, channel).await;
    let guide = on_air(&server, channel, 3600).await;
    let recording = record(&admin, &sid, guide).await;
    let id = recording["id"].as_str().unwrap();
    let buffer_dir = std::path::PathBuf::from(recording["output_dir"].as_str().unwrap());
    stop(&admin, id).await;
    let length = played_seconds(&admin, id).await;

    let had = segments(&admin, &sid).await;
    eventually("hours of later TV", 20, || async {
        segments(&admin, &sid).await > had + 2
    })
    .await;
    assert_eq!(played_seconds(&admin, id).await, length);

    assert!(live_session::enforce_retention(&buffer_dir, Duration::ZERO).await > 0);
    close(&admin, &sid).await;
    let root = buffer_dir.parent().unwrap();
    let nothing_live = std::collections::HashSet::new();
    tuner_lease::sweep_orphan_buffers(&server.pool, root, &nothing_live).await;
    tuner_lease::reconcile_on_boot(&server.pool, root)
        .await
        .unwrap();
    assert_eq!(played_seconds(&admin, id).await, length);

    admin
        .delete(&format!("/api/v1/admin/livetv/recordings/{id}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    tuner_lease::sweep_orphan_buffers(&server.pool, root, &nothing_live).await;
    assert_eq!(std::fs::read_dir(root).unwrap().count(), 0);
}

#[tokio::test]
async fn a_tune_that_dies_under_a_recording_finishes_it() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.44";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let sid = watching(&admin, channel).await;
    let guide = on_air(&server, channel, 3600).await;
    let recording = record(&admin, &sid, guide).await;
    let id = recording["id"].as_str().unwrap();

    let health = live_session::tune_health_of(&server.app_state, &sid).unwrap();
    health.die("7 Melbourne has lost its signal".into());
    eventually("the recording to finish", 15, || async {
        row(&server, id).await.status == "completed"
    })
    .await;
    assert!(played_seconds(&admin, id).await > 1.0);
    assert_eq!(held_leases(&admin).await, 0);
}

#[tokio::test]
async fn record_is_shared_while_it_runs_and_starts_afresh_once_it_has_ended() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.45";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let first = watching(&admin, channel).await;
    let guide = on_air(&server, channel, 3600).await;
    let recording = record(&admin, &first, guide).await;
    let id = recording["id"].as_str().unwrap();

    let joined: Value = admin
        .post_json(
            "/api/v1/admin/livetv/sessions",
            &json!({ "channel_id": channel }),
        )
        .await
        .assert_ok()
        .json();
    let second = joined["session_id"].as_str().unwrap();
    let watched = buffer(&admin, second).await;
    for seen in [&joined, &watched] {
        assert_eq!(seen["recording_id"], recording["id"]);
        assert_eq!(seen["recording_scheduled_end"], recording["scheduled_end"]);
    }
    assert_eq!(joined["lease"]["holder_kind"], "recording");
    for sid in [&first, second] {
        assert_eq!(record(&admin, sid, guide).await["id"], recording["id"]);
    }

    let mut earlier = vec![(id.to_string(), 0.0)];
    for sid in [&first, second] {
        let last = earlier.last_mut().unwrap();
        stop(&admin, &last.0).await;
        last.1 = played_seconds(&admin, &last.0).await;
        let quiet = buffer(&admin, sid).await;
        assert_eq!(quiet["recording_id"], json!(null));
        assert_eq!(quiet["recording_scheduled_end"], json!(null));

        let again = record(&admin, sid, guide).await;
        assert_eq!(again["status"], "recording");
        assert_eq!(buffer(&admin, sid).await["recording_id"], again["id"]);
        for (id, length) in &earlier {
            assert_ne!(again["id"], json!(id));
            assert_eq!(played_seconds(&admin, id).await, *length);
        }
        earlier.push((again["id"].as_str().unwrap().to_string(), 0.0));
    }
    let (_, total) = livetv_recordings::list_filtered(&server.pool, &Default::default(), 50, 0)
        .await
        .unwrap();
    assert_eq!(total, 3);

    // The guide shows the one that is running.
    let shown = livetv_guide::recordings_for_entries(&server.pool, &[guide])
        .await
        .unwrap();
    assert_eq!(shown.len(), 1);
    assert_eq!(shown[0].1.to_string(), earlier[2].0);
}

fn scheduled(channel: Uuid, guide: Uuid) -> livetv_recordings::CreateRecording {
    let now = OffsetDateTime::now_utc();
    livetv_recordings::CreateRecording {
        channel_id: channel,
        guide_id: Some(guide),
        series_rule_id: None,
        title: "On now".to_string(),
        episode_number: None,
        episode_title: None,
        episode_key: Some("SHOW|1".to_string()),
        series_id: Some("SHOW".to_string()),
        synopsis: None,
        scheduled_start: now - time::Duration::minutes(5),
        scheduled_end: now + time::Duration::hours(1),
        actual_start: None,
        status: "scheduled".to_string(),
        output_dir: None,
        container: Some("hls".to_string()),
        video_codec: None,
        audio_codec: None,
        padding_before_secs: 0,
        padding_after_secs: 60,
        image_url: None,
    }
}

#[tokio::test]
async fn recording_a_programme_already_scheduled_takes_that_recording_over() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.46";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let guide = on_air(&server, channel, 3600).await;
    let due = livetv_recordings::create(&server.pool, scheduled(channel, guide))
        .await
        .unwrap();
    let sid = watching(&admin, channel).await;

    let taken = record(&admin, &sid, guide).await;
    assert_eq!(taken["id"], json!(due.id));
    assert_eq!(taken["status"], "recording");
    assert_eq!(buffer(&admin, &sid).await["recording_id"], json!(due.id));

    // The scheduler's job for it is already queued, and may run long after the takeover.
    sqlx::query("UPDATE livetv_recordings SET updated_at = NOW() - INTERVAL '1 hour'")
        .execute(&server.pool)
        .await
        .unwrap();
    livetv_recording::sweep(&server.app_state).await;
    let job = LivetvRecordHandler::new(server.app_state.clone());
    let ran = job
        .execute(
            Uuid::new_v4(),
            json!({ "recording_id": due.id }),
            CancellationToken::new(),
        )
        .await
        .unwrap();
    assert_eq!(ran["skipped"], "already_claimed");
    assert_eq!(leases(&admin).await.len(), 1);
    let (_, total) = livetv_recordings::list_filtered(&server.pool, &Default::default(), 50, 0)
        .await
        .unwrap();
    assert_eq!(total, 1);
    assert!(
        livetv_recordings::create(&server.pool, scheduled(channel, guide))
            .await
            .is_err(),
        "one airing was booked twice"
    );
}

#[tokio::test]
async fn a_programme_the_scheduler_is_capturing_is_not_recorded_twice() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.47";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let guide = on_air(&server, channel, 3600).await;
    let running = livetv_recordings::create(
        &server.pool,
        livetv_recordings::CreateRecording {
            status: "recording".to_string(),
            ..scheduled(channel, guide)
        },
    )
    .await
    .unwrap();
    let sid = watching(&admin, channel).await;

    assert_eq!(
        buffer(&admin, &sid).await["recording_id"],
        json!(running.id)
    );
    assert_eq!(record(&admin, &sid, guide).await["id"], json!(running.id));
    assert_eq!(leases(&admin).await[0]["holder_kind"], "viewer");
}

#[tokio::test]
async fn a_restart_adds_to_what_the_live_buffer_had_recorded() {
    let server = TestServer::start_api_only().await;
    let ip = "127.0.0.48";
    fake_device(ip, Signal::Broadcast).await;
    let channel = channel_on(&server, ip).await;
    let admin = server.admin_client();
    let sid = watching(&admin, channel).await;
    let guide = on_air(&server, channel, 25).await;
    let recording = record(&admin, &sid, guide).await;
    let id = recording["id"].as_str().unwrap();

    // Everything in memory goes with the process; the files and the row stay.
    let (_, tune) = server
        .app_state
        .livetv
        .tunes
        .remove(&format!("c:{channel}"))
        .unwrap();
    tune.cancel.cancel();
    drop(tune);
    server.app_state.livetv.sessions.clear();
    let before = played_seconds(&admin, id).await;
    livetv_recordings::release_recording_claims(&server.pool, 90)
        .await
        .unwrap();
    LivetvRecordHandler::new(server.app_state.clone())
        .execute(
            Uuid::new_v4(),
            json!({ "recording_id": id, "resume": true }),
            CancellationToken::new(),
        )
        .await
        .unwrap();

    assert_eq!(row(&server, id).await.status, "completed");
    let after = played_seconds(&admin, id).await;
    assert!(after > before + 3.0, "{before} then {after}");
    let playlist = admin
        .get(&format!("/api/v1/admin/livetv/recordings/{id}/stream.m3u8"))
        .await
        .text();
    assert!(playlist.contains("segments/seg_"), "{playlist}");
    assert!(playlist.contains("segments/part_000/"), "{playlist}");
}

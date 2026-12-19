use crate::common::*;
use kobbler_db::repositories::{episode_skip_segments, movie_skip_segments};
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

async fn seed_movie_file(server: &TestServer) -> Uuid {
    let movie = Uuid::new_v4();
    sqlx::query("INSERT INTO movies (id, title) VALUES ($1, 'Skip Me')")
        .bind(movie)
        .execute(&server.pool)
        .await
        .unwrap();
    create_stub_movie_file(&server.pool, movie).await
}

async fn seed_episode_file(server: &TestServer) -> Uuid {
    let file = Uuid::now_v7();
    sqlx::query("INSERT INTO tv_episode_files (id, file_path, format) VALUES ($1, $2, 'mkv')")
        .bind(file)
        .bind(format!("/test/episodes/{file}.mkv"))
        .execute(&server.pool)
        .await
        .unwrap();
    file
}

fn movie_url(file: Uuid) -> String {
    format!("/api/v1/admin/movies/files/{file}/skip-segments")
}

fn episode_url(file: Uuid) -> String {
    format!("/api/v1/admin/tv/episodes/files/{file}/skip-segments")
}

fn spans(body: &Value) -> Vec<(String, f64, f64, String)> {
    body["segments"]
        .as_array()
        .expect("segments array")
        .iter()
        .map(|s| {
            (
                s["segment_type"].as_str().unwrap().to_string(),
                s["start_seconds"].as_f64().unwrap(),
                s["end_seconds"].as_f64().unwrap(),
                s["source"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

#[tokio::test]
async fn hand_set_credits_replace_the_detected_ones_and_leave_other_types_alone() {
    let server = TestServer::start_api_only().await;
    let file = seed_movie_file(&server).await;
    for (kind, start, end) in [
        ("credits", 5000.0, 5400.0),
        ("post_credits_scene", 5500.0, 5600.0),
    ] {
        movie_skip_segments::upsert(
            &server.pool,
            file,
            kind,
            start,
            end,
            "fusion",
            Some(0.9),
            None,
        )
        .await
        .unwrap();
    }
    let contributor = create_user_client(&server, "contrib@test.com", "contributor").await;

    let resp = contributor
        .put_json(
            &movie_url(file),
            &json!({
                "types": ["credits"],
                "segments": [{ "segment_type": "credits", "start_seconds": 5010.0, "end_seconds": 5390.0 }]
            }),
        )
        .await;

    resp.assert_ok();
    assert_eq!(
        spans(&resp.json()),
        vec![
            ("credits".into(), 5010.0, 5390.0, "manual".into()),
            ("post_credits_scene".into(), 5500.0, 5600.0, "fusion".into()),
        ]
    );
}

#[tokio::test]
async fn an_emptied_type_stays_gone_when_detection_runs_again() {
    let server = TestServer::start_api_only().await;
    let file = seed_episode_file(&server).await;
    episode_skip_segments::upsert(&server.pool, file, "recap", 0.0, 45.0, "fusion", None, None)
        .await
        .unwrap();

    let resp = server
        .admin_client()
        .put_json(
            &episode_url(file),
            &json!({ "types": ["recap", "intro"], "segments": [
                { "segment_type": "intro", "start_seconds": 50.0, "end_seconds": 110.0 }
            ] }),
        )
        .await;
    resp.assert_ok();
    assert_eq!(
        spans(&resp.json()),
        vec![("intro".into(), 50.0, 110.0, "manual".into())]
    );

    // A later detection pass must not undo what someone fixed by hand.
    episode_skip_segments::upsert(&server.pool, file, "recap", 0.0, 44.0, "fusion", None, None)
        .await
        .unwrap();
    episode_skip_segments::upsert(
        &server.pool,
        file,
        "intro",
        48.0,
        108.0,
        "fusion",
        None,
        None,
    )
    .await
    .unwrap();
    let rows = episode_skip_segments::list_by_episode_file(&server.pool, file)
        .await
        .unwrap();
    let kept: Vec<_> = rows
        .iter()
        .map(|r| (r.segment_type.as_str(), r.start_seconds, r.source.as_str()))
        .collect();
    assert_eq!(kept, vec![("intro", 50.0, "manual")]);
}

#[tokio::test]
async fn two_credits_spans_can_be_set_at_once() {
    let server = TestServer::start_api_only().await;
    let file = seed_movie_file(&server).await;
    let resp = server
        .admin_client()
        .put_json(
            &movie_url(file),
            &json!({ "types": ["credits"], "segments": [
                { "segment_type": "credits", "start_seconds": 5000.0, "end_seconds": 5100.0 },
                { "segment_type": "credits", "start_seconds": 5200.0, "end_seconds": 5400.0 }
            ] }),
        )
        .await;
    resp.assert_ok();
    assert_eq!(spans(&resp.json()).len(), 2);
}

#[tokio::test]
async fn viewers_cannot_change_skip_points() {
    let server = TestServer::start_api_only().await;
    let movie_file = seed_movie_file(&server).await;
    let episode_file = seed_episode_file(&server).await;
    let body = json!({ "types": ["credits"], "segments": [] });
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    viewer
        .put_json(&movie_url(movie_file), &body)
        .await
        .assert_status(StatusCode::FORBIDDEN);
    viewer
        .put_json(&episode_url(episode_file), &body)
        .await
        .assert_status(StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn bad_edits_are_refused() {
    let server = TestServer::start_api_only().await;
    let file = seed_movie_file(&server).await;
    let admin = server.admin_client();
    let span = |kind: &str, start: f64, end: f64| json!({ "segment_type": kind, "start_seconds": start, "end_seconds": end });
    let bad = [
        json!({ "types": ["credits"], "segments": [span("credits", 80.0, 12.0)] }),
        json!({ "types": ["credits"], "segments": [span("credits", -1.0, 12.0)] }),
        json!({ "types": ["credits"], "segments": [span("post_credits_scene", 1.0, 12.0)] }),
        json!({ "types": ["ad_break"], "segments": [] }),
        json!({ "types": ["credits"], "segments": [span("credits", 10.0, 50.0), span("credits", 40.0, 60.0)] }),
        json!({ "types": [], "segments": [] }),
        // Movies have no intros or recaps to skip.
        json!({ "types": ["intro"], "segments": [] }),
    ];
    for body in &bad {
        admin
            .put_json(&movie_url(file), body)
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    admin
        .put_json(
            &movie_url(Uuid::new_v4()),
            &json!({ "types": ["credits"], "segments": [] }),
        )
        .await
        .assert_status(StatusCode::NOT_FOUND);
    admin
        .put_json(
            &episode_url(Uuid::new_v4()),
            &json!({ "types": ["credits"], "segments": [] }),
        )
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

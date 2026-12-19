//! Kobload tells a fake by how little of its listed length it plays, and a likely cam by the
//! film not being out at home yet. It knows neither, so every request has to carry them.

use crate::common::debrid_rig::*;
use crate::common::debrid_upstream::UpstreamPlan;
use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::debrid_download_ahead::DebridDownloadAheadHandler;
use kobbler_jobs::handlers::movie_want::MovieWantHandler;
use kobbler_jobs::handlers::tv_want::TvWantHandler;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

fn find(request: &Value, key: &str) -> Option<Value> {
    match request {
        Value::Object(fields) => fields
            .get(key)
            .cloned()
            .or_else(|| fields.values().find_map(|v| find(v, key))),
        Value::Array(items) => items.iter().find_map(|v| find(v, key)),
        _ => None,
    }
}

async fn film(pool: &sqlx::PgPool) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        r#"INSERT INTO movies (id, title, year, release_date, runtime, release_dates, want_status)
           VALUES ($1, 'Listed Film', 2026, CURRENT_DATE - 20, 165,
                   '{"US": {"theatrical": "2026-12-01", "physical": "2027-04-01"},
                     "AU": {"digital": "2027-02-01"}}', 'wanted')"#,
    )
    .bind(id)
    .execute(pool)
    .await
    .unwrap();
    id
}

fn assert_film(entry: &str, request: &Value) {
    assert_eq!(
        find(request, "runtime_minutes"),
        Some(json!(165)),
        "{entry}"
    );
    assert_eq!(
        find(request, "home_release_date"),
        Some(json!("2027-02-01")),
        "{entry}: {request}"
    );
}

#[tokio::test]
async fn every_film_request_carries_its_length_and_home_release() {
    let rig = Rig::start(UpstreamPlan::new(noise(1024)), "film.mkv").await;
    rig.mount_search(json!([])).await;
    let server = &rig.server;
    let id = film(&server.pool).await;
    let client = server.admin_client();
    client
        .post_json("/api/v1/admin/stream/search", &json!({ "movie_id": id }))
        .await
        .assert_ok();
    let searches = rig.kobload_requests("/stream/search").await;
    assert_film("stream search", &searches[0]);
    client
        .get(&format!("/api/v1/admin/movies/{id}/releases"))
        .await;
    assert_film(
        "manual search",
        &rig.kobload_requests("/api/v1/search").await[0],
    );

    configure_kobload(server).await;
    let tip = stream_tip(server).await;
    MovieWantHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.nats_publisher.clone(),
        server.library_events.clone(),
    )
    .execute(
        Uuid::now_v7(),
        json!({ "movie_id": id }),
        CancellationToken::new(),
    )
    .await
    .unwrap();
    let wants = want_requests_since(server, tip, &id.to_string()).await;
    assert_film("want", &wants[0]);
}

#[tokio::test]
async fn a_play_carries_the_listed_length() {
    let rig = Rig::start(UpstreamPlan::new(noise(1024)), "ep.mkv").await;
    let pool = &rig.server.pool;
    let episode = season_of(&rig.server, 1).await[0];
    sqlx::query("UPDATE tv_episodes SET runtime = 62 WHERE id = $1")
        .bind(episode)
        .execute(pool)
        .await
        .unwrap();
    for (media_type, id, minutes) in [("episode", episode, 62), ("movie", film(pool).await, 165)] {
        let before = rig.kobload_requests("/stream/resolve").await.len();
        let source = if media_type == "movie" {
            Source::Usenet
        } else {
            Source::Torrent
        };
        let body = rig.resolve_body_from(source, media_type, id);
        rig.server
            .admin_client()
            .post_json("/api/v1/admin/stream/resolve", &body)
            .await;
        let resolves = rig.kobload_requests("/stream/resolve").await;
        assert_eq!(
            resolves[before]["runtime_minutes"], minutes,
            "{media_type}: {}",
            resolves[before]
        );
    }
}

/// The first episode lists its own length, the second takes the show's.
#[tokio::test]
async fn every_episode_request_carries_its_length() {
    let rig = Rig::start(UpstreamPlan::new(noise(1024)), "ep.mkv").await;
    rig.mount_search(json!([])).await;
    let server = &rig.server;
    let pool = &server.pool;
    let episodes = season_of(server, 2).await;
    let (season, show): (Uuid, Uuid) = sqlx::query_as(
        "SELECT s.id, s.show_id FROM tv_seasons s JOIN tv_episodes e ON e.season_id = s.id
         WHERE e.id = $1",
    )
    .bind(episodes[0])
    .fetch_one(pool)
    .await
    .unwrap();
    sqlx::query("UPDATE tv_episodes SET runtime = CASE WHEN id = $1 THEN 62 ELSE 0 END, want_status = 'wanted' WHERE season_id = $2")
        .bind(episodes[0])
        .bind(season)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("UPDATE tv_shows SET runtime = 48 WHERE id = $1")
        .bind(show)
        .execute(pool)
        .await
        .unwrap();
    let user: Uuid = sqlx::query_scalar("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
        .fetch_one(pool)
        .await
        .unwrap();
    for (n, (episode, minutes)) in episodes.iter().zip([62, 48]).enumerate() {
        let client = server.admin_client();
        client
            .post_json(
                "/api/v1/admin/stream/search",
                &json!({ "episode_id": episode }),
            )
            .await
            .assert_ok();
        DebridDownloadAheadHandler::new(server.app_state.clone())
            .execute(
                Uuid::now_v7(),
                json!({ "user_id": user, "episode_id": episode }),
                CancellationToken::new(),
            )
            .await
            .unwrap();
        client
            .get(&format!("/api/v1/admin/tv/episodes/{episode}/releases"))
            .await;
        let searches = rig.kobload_requests("/stream/search").await;
        let manual = rig.kobload_requests("/api/v1/search").await;
        for (entry, request) in [
            ("stream search", &searches[n * 2]),
            ("download ahead", &searches[n * 2 + 1]),
            ("manual search", &manual[n]),
        ] {
            assert_eq!(
                find(request, "runtime_minutes"),
                Some(json!(minutes)),
                "{entry}: {request}"
            );
        }
    }

    configure_kobload(server).await;
    for payload in [
        json!({ "show_id": show, "season_id": season, "refresh_only": true }),
        json!({ "show_id": show, "season_id": season, "episode_ids": episodes, "refresh_only": true }),
    ] {
        let tip = stream_tip(server).await;
        TvWantHandler::new(
            pool.clone(),
            server.runtime_config.clone(),
            server.nats_publisher.clone(),
            server.library_events.clone(),
        )
        .execute(Uuid::now_v7(), payload.clone(), CancellationToken::new())
        .await
        .unwrap();
        let wants = want_requests_since(server, tip, &season.to_string()).await;
        let sent: Vec<Value> = wants[0]["media_want"]["episodes_needed"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["runtime_minutes"].clone())
            .collect();
        assert_eq!(sent, [json!(62), json!(48)], "{payload}");
    }
}

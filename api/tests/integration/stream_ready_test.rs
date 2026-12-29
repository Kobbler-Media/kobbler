//! What a viewer follows by streaming is announced as an import is: once it can be played,
//! once per viewer, and only to those waiting for it.

use crate::common::debrid_rig::*;
use crate::common::debrid_upstream::UpstreamPlan;
use crate::common::*;
use crate::up_next_cached_test::{
    aired_days_ago, cached_release, caught_up, queued, watch, watched_days_ago, with_kobload,
};
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::debrid_download_ahead::DebridDownloadAheadHandler;
use kobbler_jobs::handlers::film_release_watch::FilmReleaseWatchHandler;
use serde_json::{Value, json};
use time::{Date, Duration, OffsetDateTime};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

async fn admin(server: &TestServer) -> Uuid {
    sqlx::query_scalar("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

/// Who was told, about what.
pub(crate) async fn told(server: &TestServer) -> Vec<(Uuid, Uuid)> {
    sqlx::query_as(
        "SELECT user_id, entity_id FROM user_notifications
         WHERE title = 'Ready to Stream' ORDER BY created_at",
    )
    .fetch_all(&server.pool)
    .await
    .unwrap()
}

async fn agent(server: &TestServer, agent_type: &str) {
    sqlx::query(
        "INSERT INTO notification_agents (id, agent_type, name, enabled, config, triggers)
         VALUES ($1, $2, $2, TRUE, '{}', '[\"on_import\"]')",
    )
    .bind(Uuid::now_v7())
    .bind(agent_type)
    .execute(&server.pool)
    .await
    .unwrap();
}

pub(crate) async fn list(server: &TestServer, media_type: &str, media_id: Uuid, days_ago: i32) {
    sqlx::query(
        "INSERT INTO watchlist_items (user_id, media_type, media_id, added_at)
         SELECT id, $1, $2, NOW() - make_interval(days => $3) FROM users WHERE role = 'admin'",
    )
    .bind(media_type)
    .bind(media_id)
    .bind(days_ago)
    .execute(&server.pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn a_new_episode_is_announced_once_to_whoever_waits_for_it() {
    let rig = Rig::start(UpstreamPlan::new(noise(MB)), "ep.mkv").await;
    rig.mount_search(json!([rig.option("newhash")])).await;
    let server = &rig.server;
    create_user_with_role(server, "not-watching@test.com", "viewer").await;
    agent(server, "webpush").await;
    let episodes = caught_up(server).await;
    let me = admin(server).await;

    watch(server).await;
    assert!(told(server).await.is_empty(), "nothing to play yet");
    server
        .process_pending_jobs(&DebridDownloadAheadHandler::new(server.app_state.clone()))
        .await;
    assert_eq!(told(server).await, [(me, episodes[1])]);
    let sent: Vec<Value> =
        sqlx::query_scalar("SELECT payload FROM job_status WHERE job_type = 'notification_send'")
            .fetch_all(&server.pool)
            .await
            .unwrap();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0]["payload"]["stream_for"], json!([me]));

    sqlx::query("DELETE FROM user_notifications")
        .execute(&server.pool)
        .await
        .unwrap();
    watch(server).await;
    assert!(
        told(server).await.is_empty(),
        "announced again once cleared"
    );
}

#[tokio::test]
async fn an_episode_another_viewers_play_put_on_disk_is_announced_too() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    let episodes = caught_up(&server).await;
    cached_release(&server, episodes[1], "played-by-another", true).await;
    watch(&server).await;
    assert_eq!(told(&server).await, [(admin(&server).await, episodes[1])]);
}

#[tokio::test]
async fn an_episode_that_was_ready_while_they_watched_is_no_news() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    let episodes = caught_up(&server).await;
    aired_days_ago(&server, episodes[0], 0).await;
    aired_days_ago(&server, episodes[1], 0).await;
    cached_release(&server, episodes[1], "whole-season-drop", true).await;
    sqlx::query("UPDATE debrid_cache_files SET completed_at = NOW() - INTERVAL '1 hour'")
        .execute(&server.pool)
        .await
        .unwrap();
    watched_days_ago(&server, episodes[0], 0).await;
    watch(&server).await;
    assert!(told(&server).await.is_empty());
}

#[tokio::test]
async fn a_kids_profile_hears_only_of_what_it_may_open() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for (allowed, heard) in [(false, 0), (true, 1)] {
        sqlx::query("TRUNCATE tv_shows, debrid_stream_sessions, debrid_cache_files CASCADE")
            .execute(&server.pool)
            .await
            .unwrap();
        let episodes = caught_up(&server).await;
        cached_release(&server, episodes[1], "kids", true).await;
        sqlx::query("UPDATE tv_shows SET kids_override = $1")
            .bind(allowed)
            .execute(&server.pool)
            .await
            .unwrap();
        sqlx::query("UPDATE users SET is_kids = TRUE")
            .execute(&server.pool)
            .await
            .unwrap();
        watch(&server).await;
        assert_eq!(told(&server).await.len(), heard, "allowed: {allowed}");
    }
}

#[tokio::test]
async fn the_premiere_of_a_watchlisted_show_is_fetched_and_announced() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for (label, aired, listed, heard) in [
        ("premiered since it was listed", 1, 20, true),
        ("already out when it was listed", 5, 2, false),
    ] {
        sqlx::query("TRUNCATE tv_shows, watchlist_items, job_status CASCADE")
            .execute(&server.pool)
            .await
            .unwrap();
        let episodes = season_of(&server, 2).await;
        aired_days_ago(&server, episodes[0], aired).await;
        aired_days_ago(&server, episodes[1], aired - 7).await;
        let show: Uuid = sqlx::query_scalar("SELECT id FROM tv_shows")
            .fetch_one(&server.pool)
            .await
            .unwrap();
        list(&server, "show", show, listed).await;
        watch(&server).await;
        assert_eq!(queued(&server).await.len(), 1, "{label}");
        cached_release(&server, episodes[0], label, true).await;
        watch(&server).await;
        let expected = if heard {
            vec![(admin(&server).await, episodes[0])]
        } else {
            vec![]
        };
        assert_eq!(told(&server).await, expected, "{label}");
        sqlx::query("DELETE FROM user_notifications")
            .execute(&server.pool)
            .await
            .unwrap();
    }
}

pub(crate) fn days_ago(days: i64) -> Date {
    OffsetDateTime::now_utc().date() - Duration::days(days)
}

pub(crate) async fn film(server: &TestServer, tmdb_id: &str, out: Date) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, year, release_date, identifiers, enriched_at)
         VALUES ($1, 'Edited Title', 2026, $2, jsonb_build_object('tmdb_id', $3::text), NOW())",
    )
    .bind(id)
    .bind(out)
    .bind(tmdb_id)
    .execute(&server.pool)
    .await
    .unwrap();
    id
}

pub(crate) async fn watch_films(server: &TestServer) {
    FilmReleaseWatchHandler::new(server.app_state.clone())
        .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
        .await
        .unwrap();
}

#[tokio::test]
async fn a_watchlisted_film_is_announced_once_it_is_out_and_a_copy_is_here() {
    for (label, out, listed, streams, heard) in [
        ("out since it was listed", 1, 10, true, true),
        ("nothing to stream yet", 1, 10, false, false),
        ("already out when listed", 10, 1, true, false),
        ("not out yet", -5, 10, true, false),
    ] {
        let rig = Rig::start(UpstreamPlan::new(noise(1024)), "film.mkv").await;
        let options = if streams {
            json!([rig.option("film")])
        } else {
            json!([])
        };
        rig.mount_search(options).await;
        let server = &rig.server;
        let movie = film(server, "550", days_ago(out)).await;
        list(server, "movie", movie, listed).await;
        watch_films(server).await;
        assert!(told(server).await.is_empty(), "{label}: no copy yet");
        server
            .process_pending_jobs(&DebridDownloadAheadHandler::new(server.app_state.clone()))
            .await;
        watch_films(server).await;
        let expected = if heard {
            vec![(admin(server).await, movie)]
        } else {
            vec![]
        };
        assert_eq!(told(server).await, expected, "{label}");
    }
}

/// TMDB knowing film 550, out at home on that date.
pub(crate) async fn tmdb_with_film(server: &TestServer, digital: Date) -> MockServer {
    let tmdb = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/movie/550"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": 550, "title": "Provider Title", "release_date": days_ago(40).to_string(),
            "genres": [],
            "release_dates": { "results": [{ "iso_3166_1": "US", "release_dates": [
                { "certification": "", "release_date": format!("{digital}T00:00:00.000Z"), "type": 4 }
            ]}]}
        })))
        .mount(&tmdb)
        .await;
    sqlx::query(
        "UPDATE video_metadata_providers
         SET config = jsonb_build_object('api_key', 'k', 'base_url', $1), enabled = true
         WHERE provider_type = 'tmdb'",
    )
    .bind(tmdb.uri())
    .execute(&server.pool)
    .await
    .unwrap();
    tmdb
}

#[tokio::test]
async fn an_awaited_films_dates_are_looked_up_again_and_nothing_else_changes() {
    let server = TestServer::start_api_only().await;
    let digital = days_ago(-20);
    let tmdb = tmdb_with_film(&server, digital).await;
    let movie = film(&server, "550", days_ago(40)).await;
    let nobodys = film(&server, "551", days_ago(40)).await;
    sqlx::query("UPDATE movies SET enriched_at = NOW() - INTERVAL '3 days'")
        .execute(&server.pool)
        .await
        .unwrap();
    list(&server, "movie", movie, 60).await;

    watch_films(&server).await;
    watch_films(&server).await;

    let home =
        "SELECT title, movie_home_release(release_dates, release_date) FROM movies WHERE id = $1";
    let refreshed: (String, Date) = sqlx::query_as(home)
        .bind(movie)
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(refreshed, ("Edited Title".to_string(), digital));
    let untouched: (String, Date) = sqlx::query_as(home)
        .bind(nobodys)
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(untouched.1, days_ago(40));
    assert_eq!(
        tmdb.received_requests().await.unwrap().len(),
        1,
        "once a day"
    );
}

#[tokio::test]
async fn plex_is_not_asked_to_scan_for_a_stream() {
    let server = TestServer::start_api_only().await;
    let plex = MockServer::start().await;
    let agent = kobbler_acquire::notifications::NotificationAgentRegistry::new()
        .create_agent(
            "plex",
            &json!({ "base_url": plex.uri(), "token": "t" }),
            &server.pool,
            Uuid::nil(),
        )
        .unwrap();
    let payload = serde_json::from_value(json!({
        "trigger": "on_import", "title": "", "message": "", "stream_for": [Uuid::nil()]
    }))
    .unwrap();
    agent.send(&payload).await.unwrap();
    assert!(plex.received_requests().await.unwrap().is_empty());
}

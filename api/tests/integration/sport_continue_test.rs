//! Sports resume on the newest event, not the oldest unwatched one: a league is followed
//! live, so last season's races are never "next".

use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

struct League {
    show_id: Uuid,
    events: Vec<Uuid>,
}

/// Two seasons of two events each, aired oldest to newest, plus one future event in the
/// newest season that is not available yet.
async fn sport_league(server: &TestServer) -> League {
    let pool = &server.pool;
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/tv/shows",
            &json!({ "title": "Test League", "year": 2025 }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let show_id: Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    sqlx::query("UPDATE tv_shows SET content_category = 'sport' WHERE id = $1")
        .bind(show_id)
        .execute(pool)
        .await
        .unwrap();

    let mut events = Vec::new();
    for (season, days_ago) in [(1, [400, 380]), (2, [30, 10])] {
        let season_id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
             VALUES ($1, $2, $3, $4, false)",
        )
        .bind(season_id)
        .bind(show_id)
        .bind(season.to_string())
        .bind(season)
        .execute(pool)
        .await
        .unwrap();
        for (i, ago) in days_ago.into_iter().chain([-20]).enumerate() {
            if season == 1 && ago < 0 {
                continue;
            }
            let id = Uuid::now_v7();
            sqlx::query(
                "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title, air_date)
                 VALUES ($1, $2, $3, $4, $5, CURRENT_DATE - $6::int)",
            )
            .bind(id)
            .bind(season_id)
            .bind((i + 1).to_string())
            .bind(i as i32 + 1)
            .bind(format!("Event S{season}E{}", i + 1))
            .bind(ago)
            .execute(pool)
            .await
            .unwrap();
            if ago > 0 {
                create_stub_episode_file(pool, id).await;
            }
            events.push(id);
        }
    }
    League { show_id, events }
}

async fn put_state(server: &TestServer, episode_id: Uuid, body: Value) {
    server
        .admin_client()
        .put_json(
            &format!("/api/v1/admin/tv/episodes/{episode_id}/watch-state"),
            &body,
        )
        .await
        .assert_ok();
}

async fn continue_episode(server: &TestServer, show_id: Uuid) -> Option<String> {
    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/tv/shows/{show_id}"))
        .await;
    resp.assert_ok();
    let json: Value = resp.json();
    assert_eq!(json["content_category"], "sport");
    json["continue_episode"]["episode_id"]
        .as_str()
        .map(String::from)
}

async fn watch_next_card(server: &TestServer) -> Option<Value> {
    let resp = server.admin_client().get("/api/v1/admin/discover").await;
    resp.assert_ok();
    let json: Value = resp.json();
    json["watch_next"]
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["title"] == "Test League")
        .cloned()
}

#[tokio::test]
async fn no_history_starts_on_the_newest_available_event() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    let newest_available = league.events[3];

    assert_eq!(
        continue_episode(&server, league.show_id).await,
        Some(newest_available.to_string())
    );
}

#[tokio::test]
async fn after_an_old_event_the_newest_event_is_next_not_the_one_after_it() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    put_state(&server, league.events[0], json!({ "watched": true })).await;

    assert_eq!(
        continue_episode(&server, league.show_id).await,
        Some(league.events[3].to_string())
    );
    let card = watch_next_card(&server)
        .await
        .expect("newest event should be on Watch Next");
    assert_eq!(card["media_id"], league.events[3].to_string());
}

#[tokio::test]
async fn watching_the_newest_event_leaves_nothing_behind_it() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    put_state(&server, league.events[3], json!({ "watched": true })).await;

    assert_eq!(continue_episode(&server, league.show_id).await, None);
    assert!(watch_next_card(&server).await.is_none());
}

#[tokio::test]
async fn watching_an_old_event_after_the_newest_does_not_bring_older_ones_back() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    put_state(&server, league.events[3], json!({ "watched": true })).await;
    put_state(&server, league.events[0], json!({ "watched": true })).await;

    assert_eq!(continue_episode(&server, league.show_id).await, None);
    assert!(watch_next_card(&server).await.is_none());
}

#[tokio::test]
async fn an_event_in_progress_is_resumed() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    put_state(&server, league.events[3], json!({ "watched": true })).await;
    put_state(
        &server,
        league.events[1],
        json!({ "watched": false, "position_seconds": 600 }),
    )
    .await;

    assert_eq!(
        continue_episode(&server, league.show_id).await,
        Some(league.events[1].to_string())
    );
    let card = watch_next_card(&server)
        .await
        .expect("in-progress event should be on Watch Next");
    assert_eq!(card["media_id"], league.events[1].to_string());
    assert_eq!(card["position_seconds"], 600);
}

#[tokio::test]
async fn watchlisted_league_without_history_offers_the_newest_event() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    watchlist(&server, &league).await;

    let card = watch_next_card(&server)
        .await
        .expect("watchlisted league should be on Watch Next");
    assert_eq!(card["media_id"], league.events[3].to_string());
}

/// Moves every aired event `days` further into the past.
async fn age(server: &TestServer, league: &League, days: i32) {
    sqlx::query(
        "UPDATE tv_episodes SET air_date = air_date - $2::int
         WHERE id = ANY($1) AND air_date < CURRENT_DATE",
    )
    .bind(&league.events)
    .bind(days)
    .execute(&server.pool)
    .await
    .unwrap();
}

async fn watchlist(server: &TestServer, league: &League) {
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/watchlist",
            &json!({ "media_type": "show", "media_id": league.show_id }),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn an_event_from_weeks_ago_is_not_up_next() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    age(&server, &league, 30).await;

    watchlist(&server, &league).await;
    assert!(watch_next_card(&server).await.is_none(), "watchlisted");
    put_state(&server, league.events[0], json!({ "watched": true })).await;
    assert!(watch_next_card(&server).await.is_none(), "followed");

    assert_eq!(
        continue_episode(&server, league.show_id).await,
        Some(league.events[3].to_string()),
        "its own page still opens on the newest event"
    );
}

#[tokio::test]
async fn an_event_left_half_way_is_dropped_once_a_newer_one_is_watched() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    put_state(
        &server,
        league.events[2],
        json!({ "watched": false, "position_seconds": 600 }),
    )
    .await;
    put_state(&server, league.events[3], json!({ "watched": true })).await;

    assert_eq!(continue_episode(&server, league.show_id).await, None);
    assert!(watch_next_card(&server).await.is_none());
}

async fn plays_after(server: &TestServer, event: Uuid) -> Option<String> {
    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/tv/episodes/{event}/next"))
        .await;
    resp.assert_success();
    (resp.status != StatusCode::NO_CONTENT)
        .then(|| {
            resp.json::<Value>()["episode_id"]
                .as_str()
                .map(String::from)
        })
        .flatten()
}

#[tokio::test]
async fn the_player_moves_on_to_recent_unwatched_events_only() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    let [old, older_next, last_month, latest] = league.events[..4] else {
        panic!("four aired events")
    };

    assert_eq!(
        plays_after(&server, old).await,
        Some(latest.to_string()),
        "not the event after it, which is as old"
    );
    assert_eq!(
        plays_after(&server, older_next).await,
        Some(latest.to_string())
    );
    assert_eq!(
        plays_after(&server, last_month).await,
        Some(latest.to_string())
    );
    assert_eq!(plays_after(&server, latest).await, None);

    put_state(&server, latest, json!({ "watched": true })).await;
    assert_eq!(plays_after(&server, last_month).await, None, "seen already");
}

async fn upcoming(server: &TestServer) -> Vec<Value> {
    let resp = server
        .admin_client()
        .get("/api/v1/admin/up-next/upcoming")
        .await;
    resp.assert_ok();
    resp.json::<Value>()["items"].as_array().unwrap().clone()
}

#[tokio::test]
async fn a_followed_leagues_next_event_is_coming_up() {
    let server = TestServer::start_api_only().await;
    let league = sport_league(&server).await;
    assert!(upcoming(&server).await.is_empty(), "nobody follows it yet");

    watchlist(&server, &league).await;
    let items = upcoming(&server).await;
    assert_eq!(items.len(), 1);
    let next = league.events[4];
    assert_eq!(items[0]["id"], next.to_string());
    assert_eq!(items[0]["media_type"], "sport");
    assert_eq!(items[0]["reason"], "watchlist");
    assert_eq!(items[0]["subtitle"], "2 Event S2E3");
    assert_eq!(items[0]["link"], format!("/sports/events/{next}"));

    // Skipping rounds is normal in sport, so only what is newer than the last one seen
    // counts as being behind.
    put_state(&server, league.events[3], json!({ "watched": true })).await;
    sqlx::query(
        "UPDATE tv_watch_states SET watched_at = NOW() - INTERVAL '90 days',
                updated_at = NOW() - INTERVAL '90 days'",
    )
    .execute(&server.pool)
    .await
    .unwrap();
    age(&server, &league, 90).await;
    let items = upcoming(&server).await;
    assert_eq!(items[0]["reason"], "watching");

    server
        .admin_client()
        .post_json(
            "/api/v1/admin/up-next/dismiss",
            &json!({ "media_type": "event", "media_id": next }),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert!(upcoming(&server).await.is_empty());
}

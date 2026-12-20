//! A league has every library feature a show has: the same list filters, bulk actions, art and
//! deletes. Only wanting differs, since a sport release is searched for event by event.

use crate::common::*;
use crate::dashboard_test::{add_watchlist, create_episode, create_season, create_show};
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::tv_want::TvWantHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const LEAGUES: &str = "/api/v1/admin/sports/leagues";

struct League {
    id: Uuid,
    season: Uuid,
    events: Vec<Uuid>,
}

async fn league(server: &TestServer, title: &str) -> League {
    let id = create_show(server, title).await;
    sqlx::query("UPDATE tv_shows SET content_category = 'sport' WHERE id = $1")
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
    let season = create_season(&server.pool, id, 2026).await;
    let mut events = Vec::new();
    for n in 1..=2 {
        events.push(create_episode(&server.pool, season, n).await);
    }
    League { id, season, events }
}

async fn describe(server: &TestServer, id: Uuid, status: &str, genre: &str) {
    sqlx::query("UPDATE tv_shows SET status = $2, genres = ARRAY[$3] WHERE id = $1")
        .bind(id)
        .bind(status)
        .bind(genre)
        .execute(&server.pool)
        .await
        .unwrap();
}

async fn want_status(server: &TestServer, event: Uuid) -> String {
    sqlx::query_scalar("SELECT want_status FROM tv_episodes WHERE id = $1")
        .bind(event)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn get(server: &TestServer, path: &str) -> Value {
    let resp = server.admin_client().get(path).await;
    resp.assert_ok();
    resp.json()
}

#[tokio::test]
async fn leagues_narrow_like_the_show_list() {
    let server = TestServer::start_api_only().await;
    let cars = league(&server, "Cars").await;
    let bikes = league(&server, "Motorbikes").await;
    let show = create_show(&server, "Motor Show").await;
    describe(&server, cars.id, "continuing", "Motorsport").await;
    describe(&server, bikes.id, "ended", "Bikes").await;
    describe(&server, show, "continuing", "Motorsport").await;
    create_stub_episode_file(&server.pool, cars.events[0]).await;
    for (event, status) in [(cars.events[1], "pending"), (bikes.events[0], "searching")] {
        sqlx::query("UPDATE tv_episodes SET want_status = $2 WHERE id = $1")
            .bind(event)
            .bind(status)
            .execute(&server.pool)
            .await
            .unwrap();
    }

    for (query, titles, letters) in [
        ("", &["Cars", "Motorbikes"][..], &["C", "M"][..]),
        ("?is_in_library=true", &["Cars"], &["C"]),
        ("?wanted=true", &["Motorbikes"], &["M"]),
        ("?status=continuing", &["Cars"], &["C"]),
        ("?genre=Bikes", &["Motorbikes"], &["M"]),
        ("?search=moto", &["Motorbikes"], &["M"]),
    ] {
        let list = get(&server, &format!("{LEAGUES}{query}")).await;
        let got: Vec<&str> = list["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|l| l["title"].as_str().unwrap())
            .collect();
        assert_eq!(got, titles, "{query}");
        assert_eq!(list["total_count"], titles.len(), "{query}");
        let bar = get(&server, &format!("{LEAGUES}/available-letters{query}")).await;
        assert_eq!(bar["letters"], json!(letters), "{query}");
        let sep = if query.is_empty() { "?" } else { "&" };
        let first = get(
            &server,
            &format!("{LEAGUES}/first-by-letter{query}{sep}letter={}", letters[0]),
        )
        .await;
        assert_eq!(first["title"], titles[0], "{query}");
    }

    // TheSportsDB gives no next date for a league, only its events'.
    for (event, days) in [
        (cars.events[0], -5),
        (cars.events[1], 20),
        (bikes.events[0], 3),
    ] {
        sqlx::query("UPDATE tv_episodes SET air_date = CURRENT_DATE + $2::int WHERE id = $1")
            .bind(event)
            .bind(days)
            .execute(&server.pool)
            .await
            .unwrap();
    }
    let soonest = get(&server, &format!("{LEAGUES}?sort=next_airing")).await;
    assert_eq!(soonest["items"][0]["title"], "Motorbikes");
    assert_eq!(soonest["items"][1]["title"], "Cars");

    let item = get(&server, &format!("{LEAGUES}?status=continuing")).await["items"][0].clone();
    assert_eq!(item["in_library_count"], 1);
    assert_eq!(item["wanted_count"], 0, "pending is not wanted");
}

/// The want jobs the shared episode, season and show endpoints queue for an event, run.
async fn searched_as_events(server: &TestServer, tip: u64, league: &League) -> Vec<Value> {
    let handler = TvWantHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.nats_publisher.clone(),
        server.library_events.clone(),
    );
    for job in jobs_of_type_since(server, tip, "kobbler", "tv_want").await {
        if job["show_id"] == json!(league.id) {
            handler
                .execute(Uuid::now_v7(), job, CancellationToken::new())
                .await
                .unwrap();
        }
    }
    assert!(
        want_requests_since(server, tip, &league.season.to_string())
            .await
            .is_empty(),
        "a season pattern finds no sport release"
    );
    jobs_of_type_since(server, tip, "kobbler", "sports_want")
        .await
        .into_iter()
        .filter(|j| j["show_id"] == json!(league.id))
        .collect()
}

#[tokio::test]
async fn wanting_an_event_through_the_shared_endpoints_searches_for_the_event() {
    let server = TestServer::start_api_only().await;
    configure_kobload(&server).await;
    for (title, path, body, whole) in [
        ("Bulk", "/api/v1/admin/tv/episodes/bulk", true, true),
        (
            "One",
            "/api/v1/admin/tv/episodes/{event}/want",
            false,
            false,
        ),
        (
            "Season",
            "/api/v1/admin/tv/seasons/{season}/want",
            false,
            true,
        ),
        (
            "League",
            "/api/v1/admin/tv/shows/{league}/want-all-missing",
            false,
            true,
        ),
    ] {
        let l = league(&server, title).await;
        let tip = stream_tip(&server).await;
        let path = path
            .replace("{event}", &l.events[0].to_string())
            .replace("{season}", &l.season.to_string())
            .replace("{league}", &l.id.to_string());
        let body = if body {
            json!({ "episode_ids": l.events, "action": "want" })
        } else {
            json!({})
        };
        server
            .admin_client()
            .post_json(&path, &body)
            .await
            .assert_success();

        assert_eq!(want_status(&server, l.events[0]).await, "wanted", "{title}");
        assert_eq!(
            want_status(&server, l.events[1]).await,
            if whole { "wanted" } else { "none" },
            "{title}"
        );
        let jobs = searched_as_events(&server, tip, &l).await;
        assert_eq!(jobs.len(), 1, "{title}");
        assert_eq!(jobs[0]["season_id"], json!(l.season), "{title}");
    }
}

#[tokio::test]
async fn a_release_picked_for_an_event_is_filed_as_an_event() {
    let server = TestServer::start_api_only().await;
    let kobload = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/api/v1/downloads"))
        .respond_with(
            ResponseTemplate::new(201)
                .set_body_json(json!({ "id": Uuid::now_v7(), "status": "queued" })),
        )
        .mount(&kobload)
        .await;
    configure_kobload_at(&server, &kobload.uri()).await;
    let l = league(&server, "Picked").await;

    server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/tv/episodes/{}/queue", l.events[0]),
            &json!({
                "source": "manual",
                "release": { "title": "Picked.2026.R01", "protocol": "usenet", "download_url": "http://x/nzb" },
            }),
        )
        .await
        .assert_success();

    let sent = kobload.received_requests().await.unwrap();
    let body: Value = serde_json::from_slice(&sent[0].body).unwrap();
    assert_eq!(body["metadata"]["source_type"], "sport_event");
    assert_eq!(body["metadata"]["title"], "Picked - 2026 Episode 1");
    assert_eq!(want_status(&server, l.events[0]).await, "downloading");
}

#[tokio::test]
async fn a_league_set_to_want_everything_starts_at_once() {
    let server = TestServer::start_api_only().await;
    for path in ["leagues/{league}", "seasons/{season}"] {
        let l = league(&server, "Auto").await;
        let path = path
            .replace("{season}", &l.season.to_string())
            .replace("{league}", &l.id.to_string());
        server
            .admin_client()
            .post_json(
                &format!("/api/v1/admin/sports/{path}/auto-want"),
                &json!({ "auto_want_mode": "all" }),
            )
            .await
            .assert_status(StatusCode::NO_CONTENT);
        assert_eq!(want_status(&server, l.events[0]).await, "wanted", "{path}");
    }
}

#[tokio::test]
async fn a_season_can_be_deleted_and_its_art_is_served() {
    let server = TestServer::start_api_only().await;
    let l = league(&server, "Art").await;
    let season = format!("/api/v1/admin/sports/seasons/{}", l.season);
    let event = format!("/api/v1/admin/sports/events/{}", l.events[0]);
    for path in [format!("{season}/poster"), format!("{event}/still")] {
        server
            .admin_client()
            .post_bytes(&path, b"\x89PNG\r\n\x1a\nart".to_vec(), "image/png")
            .await
            .assert_success();
        server.admin_client().get(&path).await.assert_ok();
    }

    server
        .admin_client()
        .delete(&season)
        .await
        .assert_status(StatusCode::NO_CONTENT);
    server
        .admin_client()
        .get(&season)
        .await
        .assert_status(StatusCode::NOT_FOUND);
    TestClient::new(&server.api_url)
        .delete(&season)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn a_watchlisted_league_links_to_its_own_page() {
    let server = TestServer::start_api_only().await;
    let l = league(&server, "Listed").await;
    let show = create_show(&server, "Show").await;
    add_watchlist(&server, "show", l.id).await;
    add_watchlist(&server, "show", show).await;

    let listed = get(&server, "/api/v1/admin/watchlist").await;
    let link = |id: Uuid| {
        let entries = listed.as_array().unwrap();
        let found = entries.iter().find(|e| e["media_id"] == json!(id));
        found.unwrap()["link"].as_str().unwrap().to_string()
    };
    assert_eq!(link(l.id), format!("/sports/{}", l.id));
    assert_eq!(link(show), format!("/tv/{show}"));
}

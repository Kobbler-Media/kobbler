//! The Wanted page lists every kind of want in one place and acts on many at once.

use crate::common::*;
use crate::kids_mode_test::kids_client;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const ITEMS: &str = "/api/v1/admin/wanted/items";
const BULK: &str = "/api/v1/admin/wanted/bulk";

async fn movie(pool: &sqlx::PgPool, title: &str, want_status: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO movies (id, title, year, want_status) VALUES ($1, $2, 2024, $3)")
        .bind(id)
        .bind(title)
        .bind(want_status)
        .execute(pool)
        .await
        .unwrap();
    id
}

async fn wanted_book(server: &TestServer, title: &str) -> Uuid {
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/wanted",
            &json!({ "title": title, "author": "Andy Weir" }),
        )
        .await;
    resp.assert_ok();
    resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap()
}

async fn show(pool: &sqlx::PgPool, title: &str, category: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO tv_shows (id, title, content_category) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(title)
        .bind(category)
        .execute(pool)
        .await
        .unwrap();
    id
}

/// A season of `total` episodes whose first `wanted` are wanted. Returns (season, episodes).
async fn season(
    pool: &sqlx::PgPool,
    show_id: Uuid,
    number: i32,
    total: i32,
    wanted: i32,
) -> (Uuid, Vec<Uuid>) {
    let season_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
         VALUES ($1, $2, $3, $3::int, false)",
    )
    .bind(season_id)
    .bind(show_id)
    .bind(number.to_string())
    .execute(pool)
    .await
    .unwrap();
    let mut episodes = Vec::new();
    for n in 1..=total {
        let id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title, want_status)
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(id)
        .bind(season_id)
        .bind(n.to_string())
        .bind(n)
        .bind(format!("Episode {n}"))
        .bind(if n <= wanted { "wanted" } else { "none" })
        .execute(pool)
        .await
        .unwrap();
        episodes.push(id);
    }
    (season_id, episodes)
}

fn find<'a>(items: &'a [Value], kind: &str, id: Uuid) -> Option<&'a Value> {
    items
        .iter()
        .find(|i| i["kind"] == kind && i["id"] == json!(id))
}

async fn items(server: &TestServer) -> Vec<Value> {
    let resp = server.admin_client().get(ITEMS).await;
    resp.assert_ok();
    resp.json::<Value>()["items"].as_array().unwrap().clone()
}

async fn bulk(client: &TestClient, action: &str, items: Value) -> TestResponse {
    client
        .post_json(BULK, &json!({ "action": action, "items": items }))
        .await
}

async fn scalar(pool: &sqlx::PgPool, sql: &'static str, id: Uuid) -> String {
    sqlx::query_scalar::<_, String>(sql)
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

// =============================================================================
// GET /api/v1/admin/wanted/items
// =============================================================================

#[tokio::test]
async fn lists_movies_books_and_tv_seasons_together() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let dune = movie(pool, "Dune: Part Two", "wanted").await;
    let holdovers = movie(pool, "The Holdovers", "searching").await;
    create_stub_movie_file(pool, holdovers).await;
    let gone = movie(pool, "Not Wanted", "none").await;
    let book = wanted_book(&server, "Project Hail Mary").await;
    let b99 = show(pool, "Brooklyn Nine-Nine", "tv").await;
    let (s6, eps) = season(pool, b99, 6, 4, 3).await;
    sqlx::query("UPDATE tv_episodes SET want_status = 'downloading' WHERE id = $1")
        .bind(eps[1])
        .execute(pool)
        .await
        .unwrap();
    let league = show(pool, "Premier League", "sport").await;
    let (sport_season, _) = season(pool, league, 2025, 2, 2).await;
    sqlx::query("UPDATE tv_seasons SET title = '2025/26' WHERE id = $1")
        .bind(sport_season)
        .execute(pool)
        .await
        .unwrap();

    let items = items(&server).await;

    let m = find(&items, "movie", dune).expect("wanted movie listed");
    assert_eq!(m["title"], "Dune: Part Two");
    assert_eq!(m["year"], 2024);
    assert_eq!(m["want_status"], "wanted");
    assert_eq!(m["has_file"], false);
    assert_eq!(find(&items, "movie", holdovers).unwrap()["has_file"], true);
    assert!(find(&items, "movie", gone).is_none());

    let b = find(&items, "book", book).expect("wanted book listed");
    assert_eq!(b["author"], "Andy Weir");

    let s = find(&items, "tv_season", s6).expect("wanted season listed");
    assert_eq!(s["title"], "Brooklyn Nine-Nine");
    assert_eq!(s["show_id"], json!(b99));
    assert_eq!(s["season_identifier"], "6");
    assert_eq!(s["episodes"], 3);
    assert_eq!(s["season_episodes"], 4);
    assert_eq!(
        s["want_status"], "downloading",
        "the most advanced episode speaks for the season"
    );
    assert_eq!(s["content_category"], "tv");
    let sport = find(&items, "tv_season", sport_season).expect("wanted league season listed");
    assert_eq!(sport["title"], "Premier League");
    assert_eq!(sport["content_category"], "sport");
    assert_eq!(sport["season_title"], "2025/26");
    assert_eq!(sport["episodes"], 2);
}

#[tokio::test]
async fn a_book_found_through_its_author_is_not_wanted() {
    let server = TestServer::start_api_only().await;
    let asked_for = wanted_book(&server, "Project Hail Mary").await;
    let discovered = Uuid::now_v7();
    sqlx::query("INSERT INTO books (id, title, want_status) VALUES ($1, 'Artemis', 'pending')")
        .bind(discovered)
        .execute(&server.pool)
        .await
        .unwrap();

    let listed = items(&server).await;
    assert!(find(&listed, "book", asked_for).is_some());
    assert!(find(&listed, "book", discovered).is_none());

    let client = server.admin_client();
    let wanted: Value = client.get("/api/v1/admin/wanted").await.json();
    let titles: Vec<&Value> = wanted["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| &i["title"])
        .collect();
    assert_eq!(titles, [&json!("Project Hail Mary")]);
    client
        .get(&format!("/api/v1/admin/wanted/{discovered}"))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    let stats = kobbler_db::repositories::chat_tools::library_stats(&server.pool)
        .await
        .unwrap();
    assert_eq!(stats.books_wanted, 1);
}

#[tokio::test]
async fn the_list_comes_in_pages_with_a_total() {
    let server = TestServer::start_api_only().await;
    for n in 0..5 {
        movie(&server.pool, &format!("Film {n}"), "wanted").await;
    }
    let client = server.admin_client();
    let mut seen = std::collections::BTreeSet::new();
    for (offset, len) in [(0, 2), (2, 2), (4, 1), (6, 0)] {
        let page: Value = client
            .get(&format!("{ITEMS}?limit=2&offset={offset}"))
            .await
            .json();
        assert_eq!(page["total"], 5);
        let rows = page["items"].as_array().unwrap();
        assert_eq!(rows.len(), len, "offset {offset}");
        seen.extend(rows.iter().map(|i| i["id"].to_string()));
    }
    assert_eq!(seen.len(), 5);
}

#[tokio::test]
async fn listing_needs_a_manager() {
    let server = TestServer::start_api_only().await;
    TestClient::new(&server.api_url)
        .get(ITEMS)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    create_user_client(&server, "viewer@test.com", "viewer")
        .await
        .get(ITEMS)
        .await
        .assert_status(StatusCode::FORBIDDEN);
    kids_client(&server, "kid@test.com")
        .await
        .get(ITEMS)
        .await
        .assert_status(StatusCode::FORBIDDEN);
    create_user_client(&server, "contrib@test.com", "contributor")
        .await
        .get(ITEMS)
        .await
        .assert_ok();
}

// =============================================================================
// POST /api/v1/admin/wanted/bulk
// =============================================================================

#[tokio::test]
async fn unwant_takes_each_kind_off_the_list() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let dune = movie(pool, "Dune", "wanted").await;
    let book = wanted_book(&server, "Piranesi").await;
    let b99 = show(pool, "Brooklyn Nine-Nine", "tv").await;
    let (s6, eps) = season(pool, b99, 6, 3, 2).await;

    let resp = bulk(
        &server.admin_client(),
        "unwant",
        json!([
            { "kind": "movie", "id": dune },
            { "kind": "book", "id": book },
            { "kind": "tv_season", "id": s6 },
            { "kind": "movie", "id": Uuid::now_v7() },
        ]),
    )
    .await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["done"], 3);
    assert_eq!(
        body["skipped"], 1,
        "an id that is gone is skipped, not an error"
    );
    assert_eq!(body["failed"], 0);
    assert_eq!(body["results"].as_array().unwrap().len(), 4);
    assert_eq!(body["results"][3]["outcome"], "skipped");

    assert_eq!(
        scalar(pool, "SELECT want_status FROM movies WHERE id = $1", dune).await,
        "none"
    );
    assert_eq!(
        scalar(pool, "SELECT want_status FROM books WHERE id = $1", book).await,
        "skipped"
    );
    for ep in &eps[..2] {
        assert_eq!(
            scalar(
                pool,
                "SELECT want_status FROM tv_episodes WHERE id = $1",
                *ep
            )
            .await,
            "none"
        );
    }
    let left = items(&server).await;
    assert!(find(&left, "movie", dune).is_none());
    assert!(find(&left, "book", book).is_none());
    assert!(find(&left, "tv_season", s6).is_none());
}

#[tokio::test]
async fn search_asks_kobload_to_search_each_pattern_now() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let dune = movie(pool, "Dune", "wanted").await;
    let b99 = show(pool, "Brooklyn Nine-Nine", "tv").await;
    let (s6, _) = season(pool, b99, 6, 2, 2).await;
    let tip = stream_tip(&server).await;

    let resp = bulk(
        &server.admin_client(),
        "search",
        json!([{ "kind": "movie", "id": dune }, { "kind": "tv_season", "id": s6 }]),
    )
    .await;
    resp.assert_ok();
    assert_eq!(resp.json::<Value>()["done"], 2);

    for source in [dune, s6] {
        let jobs =
            kobload_jobs_since(&server, tip, "search_pattern_now", &source.to_string()).await;
        assert_eq!(jobs.len(), 1, "one search for {source}");
    }
}

#[tokio::test]
async fn cancel_rejects_the_active_download_and_skips_what_is_not_downloading() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let kobload = MockServer::start().await;
    configure_kobload_at(&server, &kobload.uri()).await;
    let dune = movie(pool, "Dune", "downloading").await;
    let idle = movie(pool, "Poor Things", "wanted").await;
    let pattern = Uuid::now_v7();
    let matched = Uuid::now_v7();
    let now = "2026-12-17T10:00:00Z";
    Mock::given(method("GET"))
        .and(path("/api/v1/watch"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "items": [{
                "id": pattern, "source_system": "kobbler", "source_id": dune.to_string(),
                "callback_url": "", "patterns": [], "match_mode": "any", "status": "downloading",
                "created_at": now, "updated_at": now
            }],
            "next_cursor": null
        })))
        .mount(&kobload)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v1/watch-matches"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "items": [{
                "id": matched, "watch_pattern_id": pattern, "release_guid": "g",
                "release_title": "Dune.2024.2160p", "action": "downloaded",
                "download_id": Uuid::now_v7(), "created_at": now
            }],
            "next_cursor": null
        })))
        .mount(&kobload)
        .await;
    Mock::given(method("POST"))
        .and(path(format!("/api/v1/watch/matches/{matched}/reject")))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&kobload)
        .await;

    let resp = bulk(
        &server.admin_client(),
        "cancel",
        json!([{ "kind": "movie", "id": dune }, { "kind": "movie", "id": idle }]),
    )
    .await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(
        [&body["done"], &body["skipped"], &body["failed"]],
        [1, 1, 0]
    );
    assert_eq!(body["results"][0]["outcome"], "done");
    assert_eq!(body["results"][1]["outcome"], "skipped");
}

#[tokio::test]
async fn cancel_without_kobload_reports_each_item_failed() {
    let server = TestServer::start_api_only().await;
    let dune = movie(&server.pool, "Dune", "downloading").await;
    let resp = bulk(
        &server.admin_client(),
        "cancel",
        json!([{ "kind": "movie", "id": dune }]),
    )
    .await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["failed"], 1);
    assert!(
        body["results"][0]["error"]
            .as_str()
            .is_some_and(|e| !e.is_empty())
    );
}

#[tokio::test]
async fn bulk_rejects_bad_input() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    bulk(&admin, "unwant", json!([]))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    let too_many: Vec<Value> = (0..501)
        .map(|_| json!({ "kind": "movie", "id": Uuid::now_v7() }))
        .collect();
    bulk(&admin, "unwant", json!(too_many))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    bulk(
        &admin,
        "explode",
        json!([{ "kind": "movie", "id": Uuid::now_v7() }]),
    )
    .await
    .assert_status(StatusCode::UNPROCESSABLE_ENTITY);
    bulk(
        &admin,
        "unwant",
        json!([{ "kind": "podcast", "id": Uuid::now_v7() }]),
    )
    .await
    .assert_status(StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn bulk_needs_a_manager() {
    let server = TestServer::start_api_only().await;
    let dune = movie(&server.pool, "Dune", "wanted").await;
    let one = json!([{ "kind": "movie", "id": dune }]);
    bulk(&TestClient::new(&server.api_url), "unwant", one.clone())
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    bulk(
        &create_user_client(&server, "viewer@test.com", "viewer").await,
        "unwant",
        one.clone(),
    )
    .await
    .assert_status(StatusCode::FORBIDDEN);
    bulk(
        &kids_client(&server, "kid@test.com").await,
        "unwant",
        one.clone(),
    )
    .await
    .assert_status(StatusCode::FORBIDDEN);
    assert_eq!(
        scalar(
            &server.pool,
            "SELECT want_status FROM movies WHERE id = $1",
            dune
        )
        .await,
        "wanted"
    );
    bulk(
        &create_user_client(&server, "contrib@test.com", "contributor").await,
        "unwant",
        one,
    )
    .await
    .assert_ok();
}

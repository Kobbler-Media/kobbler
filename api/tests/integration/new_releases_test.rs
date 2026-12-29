//! The New Releases row on Home, and the filterable list behind its "See all".

use crate::common::*;
use crate::kids_mode_test::kids_client;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::discover_sync::DiscoverSyncHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use time::{Duration, OffsetDateTime};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const LIST: &str = "/api/v1/admin/discover/new";

fn day(days_ago: i64) -> String {
    (OffsetDateTime::now_utc().date() - Duration::days(days_ago)).to_string()
}

fn movie(id: i64, days_ago: i64, score: f64) -> Value {
    json!({ "id": id, "title": format!("Movie {id}"), "release_date": day(days_ago),
            "vote_average": score, "vote_count": 100 })
}

fn show(id: i64, days_ago: i64, score: f64) -> Value {
    json!({ "id": id, "name": format!("Show {id}"), "first_air_date": day(days_ago),
            "vote_average": score, "vote_count": 100 })
}

async fn mount(tmdb: &MockServer, media: &str, page: u32, total_pages: u32, results: Vec<Value>) {
    Mock::given(method("GET"))
        .and(path(format!("/discover/{media}")))
        .and(query_param("page", page.to_string()))
        .and(query_param("with_original_language", "en"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "page": page, "total_pages": total_pages, "results": results
        })))
        .mount(tmdb)
        .await;
}

async fn server_with_tmdb() -> (TestServer, MockServer) {
    let server = TestServer::start_api_only().await;
    let tmdb = MockServer::start().await;
    sqlx::query(
        "UPDATE video_metadata_providers
         SET config = jsonb_build_object('api_key', 'k', 'base_url', $1), enabled = true
         WHERE provider_type = 'tmdb'",
    )
    .bind(tmdb.uri())
    .execute(&server.pool)
    .await
    .unwrap();
    (server, tmdb)
}

fn titles(body: &Value) -> Vec<String> {
    body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["title"].as_str().unwrap().to_string())
        .collect()
}

async fn list(client: &TestClient, query: &str) -> Value {
    let resp = client.get(&format!("{LIST}?{query}")).await;
    resp.assert_ok();
    resp.json()
}

#[tokio::test]
async fn movies_and_shows_come_as_one_list_in_the_order_asked_for() {
    let (server, tmdb) = server_with_tmdb().await;
    mount(
        &tmdb,
        "movie",
        1,
        1,
        vec![movie(1, 1, 6.0), movie(2, 9000, 9.9), movie(3, 5, 5.0)],
    )
    .await;
    mount(
        &tmdb,
        "tv",
        1,
        1,
        vec![show(4, 0, 8.0), show(5, 3, 7.0), show(6, 40, 5.5)],
    )
    .await;
    let client = server.admin_client();

    for (query, expected) in [
        (
            "sort=newest",
            vec!["Show 4", "Movie 1", "Show 5", "Movie 3", "Show 6"],
        ),
        (
            "sort=rating",
            vec!["Show 4", "Show 5", "Movie 1", "Show 6", "Movie 3"],
        ),
        (
            "sort=popular",
            vec!["Movie 1", "Show 4", "Movie 3", "Show 5", "Show 6"],
        ),
        ("type=movie", vec!["Movie 1", "Movie 3"]),
        ("type=tv", vec!["Show 4", "Show 5", "Show 6"]),
        ("genre=Horror", vec!["Movie 1", "Movie 3"]),
    ] {
        let body = list(&client, query).await;
        assert_eq!(
            titles(&body),
            expected,
            "{query}; Movie 2 is a reissue of an old film"
        );
        assert_eq!(body["next_cursor"], Value::Null, "{query}");
    }
    let first = &list(&client, "sort=newest").await["items"][0];
    assert_eq!(first["release_date"], day(0));
    assert_eq!(first["media_type"], "tv");
}

#[tokio::test]
async fn paging_reaches_every_title_once() {
    let (server, tmdb) = server_with_tmdb().await;
    mount(
        &tmdb,
        "movie",
        1,
        2,
        (0..20).map(|i| movie(i, i, 7.0)).collect(),
    )
    .await;
    mount(
        &tmdb,
        "movie",
        2,
        2,
        (20..25).map(|i| movie(i, i, 7.0)).collect(),
    )
    .await;
    mount(
        &tmdb,
        "tv",
        1,
        1,
        (0..7).map(|i| show(i, i * 3, 7.0)).collect(),
    )
    .await;
    let client = server.admin_client();

    let mut seen: Vec<Value> = Vec::new();
    let mut cursor = String::new();
    loop {
        let body = list(&client, &format!("limit=10&cursor={cursor}")).await;
        seen.extend(body["items"].as_array().unwrap().clone());
        match body["next_cursor"].as_str() {
            Some(next) => cursor = next.to_string(),
            None => break,
        }
    }

    let dates: Vec<&str> = seen
        .iter()
        .map(|i| i["release_date"].as_str().unwrap())
        .collect();
    assert!(dates.is_sorted_by(|a, b| a >= b), "{dates:?}");
    let ids: std::collections::BTreeSet<String> = seen
        .iter()
        .map(|i| format!("{}{}", i["media_type"], i["provider_id"]))
        .collect();
    assert_eq!((seen.len(), ids.len()), (32, 32));
}

#[tokio::test]
async fn filters_reach_tmdb() {
    let (server, tmdb) = server_with_tmdb().await;
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .mount(&tmdb)
        .await;
    list(
        &server.admin_client(),
        "days=30&min_score=7&min_votes=50&genre=Action&service=8&sort=rating",
    )
    .await;

    let asked: Vec<(String, std::collections::HashMap<String, String>)> = tmdb
        .received_requests()
        .await
        .unwrap()
        .iter()
        .map(|r| {
            (
                r.url.path().to_string(),
                r.url.query_pairs().into_owned().collect(),
            )
        })
        .collect();
    assert_eq!(asked.len(), 2, "{asked:?}");
    for (path, q) in &asked {
        let movies = path == "/discover/movie";
        let (since, until, genre) = if movies {
            ("release_date.gte", "release_date.lte", "28")
        } else {
            ("first_air_date.gte", "first_air_date.lte", "10759")
        };
        assert_eq!(q[since], day(30));
        assert_eq!(q[until], day(0));
        assert_eq!(q["with_genres"], genre);
        assert_eq!(q["vote_average.gte"], "7");
        assert_eq!(q["vote_count.gte"], "50");
        assert_eq!(q["with_watch_providers"], "8");
        assert_eq!(q["sort_by"], "vote_average.desc");
        assert_eq!(q.contains_key("with_release_type"), movies);
    }
}

#[tokio::test]
async fn all_time_reaches_past_the_first_films() {
    let (server, tmdb) = server_with_tmdb().await;
    mount(
        &tmdb,
        "movie",
        1,
        1,
        vec![movie(1, 1, 6.0), movie(2, 40_000, 9.0)],
    )
    .await;
    mount(&tmdb, "tv", 1, 1, vec![show(3, 20_000, 8.0)]).await;
    let client = server.admin_client();

    for (days, expected) in [
        (55_000, vec!["Movie 1", "Show 3", "Movie 2"]),
        (i64::MAX, vec!["Movie 1", "Show 3", "Movie 2"]),
        (365, vec!["Movie 1"]),
    ] {
        let body = list(&client, &format!("days={days}")).await;
        assert_eq!(titles(&body), expected, "{days} days");
    }
}

#[tokio::test]
async fn all_time_leaves_out_reissues_of_the_last_year_and_reads_on_into_older_films() {
    let (server, tmdb) = server_with_tmdb().await;
    let answer = |results: Vec<Value>| {
        ResponseTemplate::new(200).set_body_json(json!({ "total_pages": 1, "results": results }))
    };
    let reissue = movie(9, 0, 7.0);
    Mock::given(path("/discover/movie"))
        .and(query_param("primary_release_date.gte", day(730)))
        .respond_with(answer(vec![movie(1, 1, 6.0), movie(2, 300, 6.0)]))
        .mount(&tmdb)
        .await;
    Mock::given(path("/discover/movie"))
        .respond_with(answer(vec![
            reissue,
            movie(1, 1, 6.0),
            movie(2, 300, 6.0),
            movie(3, 366, 6.0),
            movie(4, 9000, 6.0),
        ]))
        .with_priority(10)
        .mount(&tmdb)
        .await;
    mount(&tmdb, "tv", 1, 1, vec![show(5, 400, 8.0)]).await;
    let client = server.admin_client();

    for limit in [1, 2, 40] {
        let mut seen = Vec::new();
        let mut cursor = String::new();
        loop {
            let body = list(
                &client,
                &format!("days=55000&limit={limit}&cursor={cursor}"),
            )
            .await;
            seen.extend(titles(&body));
            match body["next_cursor"].as_str() {
                Some(next) => cursor = next.to_string(),
                None => break,
            }
        }
        assert_eq!(
            seen,
            ["Movie 1", "Movie 2", "Movie 3", "Show 5", "Movie 4"],
            "{limit} at a time"
        );
    }
}

#[tokio::test]
async fn who_may_ask_and_what_is_refused() {
    let (server, tmdb) = server_with_tmdb().await;
    mount(&tmdb, "movie", 1, 1, vec![movie(1, 1, 6.0)]).await;
    mount(&tmdb, "tv", 1, 1, vec![show(2, 1, 6.0)]).await;
    let admin = server.admin_client();

    for bad in ["sort=worst", "genre=Nonsense", "cursor=abc", "type=book"] {
        admin
            .get(&format!("{LIST}?{bad}"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    TestClient::new(&server.api_url)
        .get(LIST)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    let kids = kids_client(&server, "kid@test.com").await;
    for path in [LIST.to_string(), format!("{LIST}/filters")] {
        kids.get(&path).await.assert_status(StatusCode::NOT_FOUND);
    }

    let filters: Value = admin.get(&format!("{LIST}/filters")).await.json();
    assert!(
        filters["genres"]
            .as_array()
            .unwrap()
            .contains(&json!("Horror"))
    );
    assert_eq!(filters["services"], json!([]));

    admin
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "disabled_sections": ["tv"] }),
        )
        .await
        .assert_ok();
    assert_eq!(titles(&list(&admin, "").await), ["Movie 1"]);
}

#[tokio::test]
async fn without_a_tmdb_key_the_list_says_so() {
    let server = TestServer::start_api_only().await;
    server
        .admin_client()
        .get(LIST)
        .await
        .assert_status(StatusCode::SERVICE_UNAVAILABLE);
}

#[tokio::test]
async fn home_gets_a_row_that_alternates_the_newest_of_each() {
    let (server, tmdb) = server_with_tmdb().await;
    for (media, votes, results) in [
        (
            "movie",
            "50",
            vec![movie(1, 1, 6.0), movie(2, 2, 6.0), movie(3, 3, 6.0)],
        ),
        ("tv", "10", vec![show(4, 10, 8.0), show(5, 30, 7.0)]),
    ] {
        Mock::given(method("GET"))
            .and(path(format!("/discover/{media}")))
            .and(query_param("vote_count.gte", votes))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "total_pages": 1, "results": results
            })))
            .mount(&tmdb)
            .await;
    }
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .with_priority(10)
        .mount(&tmdb)
        .await;

    DiscoverSyncHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.storage_root(),
    )
    .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
    .await
    .unwrap();

    let home: Value = server
        .admin_client()
        .get("/api/v1/admin/discover")
        .await
        .json();
    let row = &home["sections"][0];
    assert_eq!(row["section_key"], "new_releases", "{home}");
    assert_eq!(row["title"], "New Releases");
    assert_eq!(
        titles(row),
        ["Movie 1", "Show 4", "Movie 2", "Show 5", "Movie 3"]
    );
}

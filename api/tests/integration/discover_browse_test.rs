//! The Discover page: every row of Home and Upcoming under one set of filters.

use crate::common::*;
use crate::kids_mode_test::kids_client;
use reqwest::StatusCode;
use serde_json::{Value, json};
use time::{Duration, OffsetDateTime};
use uuid::Uuid;
use wiremock::matchers::{method, path, path_regex, query_param, query_param_contains};
use wiremock::{Mock, MockServer, ResponseTemplate};

const BROWSE: &str = "/api/v1/admin/discover/browse";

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
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "discover_streaming_services": [{ "id": 8, "name": "Netflix" }] }),
        )
        .await
        .assert_ok();
    (server, tmdb)
}

fn today(plus: i64) -> String {
    (OffsetDateTime::now_utc().date() + Duration::days(plus)).to_string()
}

fn found(titles: Value) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_json(json!({ "total_pages": 1, "results": titles }))
}

fn title(id: i64, name: &str) -> Value {
    json!({ "id": id, "title": name, "name": name, "release_date": today(-5),
            "first_air_date": today(-5), "original_language": "en", "genre_ids": [27], "vote_average": 7.0, "vote_count": 90 })
}

/// Every list finds one title; what is still to come is a film of its own.
async fn mount_lists(tmdb: &MockServer) {
    for (kind, id) in [("movie", 1), ("tv", 2)] {
        for list in [
            format!("/discover/{kind}"),
            format!("/trending/{kind}/week"),
        ] {
            Mock::given(path(list))
                .respond_with(found(json!([title(id, kind)])))
                .with_priority(5)
                .mount(tmdb)
                .await;
        }
    }
    Mock::given(path("/discover/movie"))
        .and(query_param("primary_release_date.gte", today(1)))
        .respond_with(found(json!([title(3, "Soon")])))
        .with_priority(1)
        .mount(tmdb)
        .await;
}

async fn browse(client: &TestClient, query: &str) -> Value {
    let resp = client.get(&format!("{BROWSE}?{query}")).await;
    resp.assert_ok();
    resp.json()
}

fn keys(body: &Value) -> Vec<&str> {
    body["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["section_key"].as_str().unwrap())
        .collect()
}

fn row<'a>(body: &'a Value, key: &str) -> &'a Value {
    body["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["section_key"] == key)
        .unwrap_or_else(|| panic!("no {key} in {body}"))
}

#[tokio::test]
async fn it_has_every_row_of_home_hidden_ones_too_and_what_is_to_come() {
    let (server, tmdb) = server_with_tmdb().await;
    mount_lists(&tmdb).await;
    let admin = server.admin_client();
    admin
        .put_json(
            "/api/v1/admin/discover/rows",
            &json!({ "rows": [
                { "id": "popular_tv", "hidden": true },
                { "title": "Scary", "list": "popular", "params": { "genre": "Horror" } }
            ] }),
        )
        .await
        .assert_ok();

    let body = browse(&admin, "").await;
    let custom = keys(&body)[1].to_string();
    assert!(custom.starts_with("custom_"), "{body}");
    assert_eq!(
        keys(&body),
        [
            "popular_tv",
            &custom,
            "new_releases",
            "upcoming",
            "trending_tv",
            "trending_movies",
            "popular_movies",
            "service_8"
        ]
    );
    let soon = row(&body, "upcoming");
    assert_eq!(soon["items"][0]["title"], "Soon");
    assert_eq!(soon["see_all"], json!({ "list": "upcoming", "params": {} }));
    assert_eq!(body["for_you"], json!([]));
}

#[tokio::test]
async fn filters_narrow_every_row_and_drop_the_ones_they_cannot() {
    let (server, tmdb) = server_with_tmdb().await;
    mount_lists(&tmdb).await;
    let admin = server.admin_client();

    let films = browse(&admin, "type=movie").await;
    assert_eq!(
        keys(&films),
        [
            "new_releases",
            "upcoming",
            "trending_movies",
            "popular_movies",
            "service_8"
        ]
    );
    let horror = browse(&admin, "genre=Horror&min_score=6").await;
    assert_eq!(
        row(&horror, "service_8")["see_all"],
        json!({ "list": "popular",
                "params": { "min_score": "6", "genre": "Horror", "service": "8" } })
    );
    assert!(
        !keys(&horror).contains(&"popular_tv"),
        "TMDB has no horror shows"
    );
    let on_netflix = browse(&admin, "service=8").await;
    assert!(
        !keys(&on_netflix).iter().any(|k| k.starts_with("trending")),
        "Trending can't be narrowed by service"
    );
    assert_eq!(
        keys(&browse(&admin, "service=9").await),
        ["new_releases", "upcoming", "popular_tv", "popular_movies"],
        "a row for one service has nothing of another"
    );
    let asked = tmdb.received_requests().await.unwrap();
    assert!(asked.iter().any(|r| {
        let q = r.url.query().unwrap_or_default();
        q.contains("with_genres=27") && q.contains("vote_average.gte=6")
    }));
}

#[tokio::test]
async fn titles_on_disk_are_left_out() {
    let (server, tmdb) = server_with_tmdb().await;
    mount_lists(&tmdb).await;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, identifiers) VALUES ($1, 'M', '{\"tmdb_id\":\"1\"}')",
    )
    .bind(id)
    .execute(&server.pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO movie_files (id, movie_id, file_path, format) VALUES (gen_random_uuid(), $1, '/m.mkv', 'mkv')")
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
    let admin = server.admin_client();
    assert!(!keys(&browse(&admin, "").await).contains(&"popular_movies"));
    assert!(keys(&browse(&admin, "owned=show").await).contains(&"popular_movies"));
}

#[tokio::test]
async fn upcoming_is_a_list_of_its_own() {
    let (server, tmdb) = server_with_tmdb().await;
    Mock::given(method("GET"))
        .respond_with(found(json!([])))
        .mount(&tmdb)
        .await;
    let admin = server.admin_client();
    admin
        .get("/api/v1/admin/discover/upcoming?days=30&genre=Comedy")
        .await
        .assert_ok();
    let asked = tmdb.received_requests().await.unwrap();
    assert_eq!(asked.len(), 2);
    for request in &asked {
        let field = if request.url.path() == "/discover/movie" {
            "primary_release_date"
        } else {
            "first_air_date"
        };
        let q = request.url.query().unwrap();
        for part in [
            format!("{field}.gte={}", today(1)),
            format!("{field}.lte={}", today(30)),
            "with_genres=35".into(),
            "sort_by=popularity.desc".into(),
        ] {
            assert!(q.contains(&part), "{part} not in {q}");
        }
    }
    admin
        .get("/api/v1/admin/discover/upcoming?sort=rating")
        .await
        .assert_status(StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn who_may_ask_and_what_goes_wrong() {
    let (server, tmdb) = server_with_tmdb().await;
    TestClient::new(&server.api_url)
        .get(BROWSE)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    kids_client(&server, "kid@browse.test")
        .await
        .get(BROWSE)
        .await
        .assert_status(StatusCode::NOT_FOUND);
    let admin = server.admin_client();
    for bad in ["genre=Nope", "type=book", "min_score=high"] {
        admin
            .get(&format!("{BROWSE}?{bad}"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    Mock::given(path("/discover/movie"))
        .respond_with(found(json!([title(1, "Up")])))
        .mount(&tmdb)
        .await;
    Mock::given(path_regex("^/(discover/tv|trending)"))
        .respond_with(ResponseTemplate::new(500))
        .mount(&tmdb)
        .await;
    assert_eq!(
        keys(&browse(&admin, "type=movie").await),
        ["new_releases", "upcoming", "popular_movies", "service_8"],
        "a row that fails leaves the rest"
    );
    admin
        .get(&format!("{BROWSE}?type=tv"))
        .await
        .assert_status(StatusCode::BAD_GATEWAY);
}

#[tokio::test]
async fn titles_searched_for_outside_the_library_can_be_narrowed() {
    let (server, tmdb) = server_with_tmdb().await;
    for kind in ["movie", "tv"] {
        let of = |id: i64, genre: u32, score: f64, year: u32| {
            json!({ "id": id, "title": format!("T{id}"), "name": format!("T{id}"),
                    "release_date": format!("{year}-01-01"), "first_air_date": format!("{year}-01-01"),
                    "genre_ids": [genre], "vote_average": score, "vote_count": 10 })
        };
        let fantasy = if kind == "movie" { 14 } else { 10765 };
        Mock::given(path(format!("/search/{kind}")))
            .and(query_param_contains("query", "dune"))
            .respond_with(found(json!([
                of(1, fantasy, 8.0, 2021),
                of(2, 35, 9.0, 1984),
                of(3, fantasy, 4.0, 2000)
            ])))
            .mount(&tmdb)
            .await;
    }
    let admin = server.admin_client();
    for kind in ["movies", "tv"] {
        for (query, expected) in [
            ("", vec!["T1", "T2", "T3"]),
            ("&genre=Fantasy", vec!["T1", "T3"]),
            ("&genre=Fantasy&min_score=6", vec!["T1"]),
            ("&year_to=2000", vec!["T2", "T3"]),
            ("&year_from=2000&year_to=2010", vec!["T3"]),
        ] {
            let resp = admin
                .get(&format!(
                    "/api/v1/admin/video-metadata/search/{kind}?q=dune&provider=tmdb{query}"
                ))
                .await;
            resp.assert_ok();
            let body: Value = resp.json();
            let mut got: Vec<&str> = body["results"]
                .as_array()
                .unwrap()
                .iter()
                .map(|r| r["title"].as_str().unwrap())
                .collect();
            got.sort_unstable();
            assert_eq!(got, expected, "{kind}{query}");
        }
        admin
            .get(&format!(
                "/api/v1/admin/video-metadata/search/{kind}?q=dune&genre=Nope"
            ))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
}

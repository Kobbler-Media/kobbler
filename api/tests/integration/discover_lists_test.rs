//! The filterable lists behind "See all" on Home, and the New Releases row itself.

use crate::common::*;
use crate::kids_mode_test::kids_client;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::discover_sync::DiscoverSyncHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::collections::BTreeSet;
use time::{Duration, OffsetDateTime};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path, path_regex, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const LIST: &str = "/api/v1/admin/discover/new";
const POPULAR: &str = "/api/v1/admin/discover/popular";
const TRENDING: &str = "/api/v1/admin/discover/trending";
const UPCOMING: &str = "/api/v1/admin/discover/upcoming";

fn day(days_ago: i64) -> String {
    (OffsetDateTime::now_utc().date() - Duration::days(days_ago)).to_string()
}

fn movie(id: i64, days_ago: i64, score: f64) -> Value {
    json!({ "id": id, "title": format!("Movie {id}"), "release_date": day(days_ago),
            "original_language": "en", "vote_average": score, "vote_count": 100 })
}

fn show(id: i64, days_ago: i64, score: f64) -> Value {
    json!({ "id": id, "name": format!("Show {id}"), "first_air_date": day(days_ago),
            "original_language": "en", "vote_average": score, "vote_count": 100 })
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
    list_at(client, LIST, query).await
}

async fn list_at(client: &TestClient, path: &str, query: &str) -> Value {
    let resp = client.get(&format!("{path}?{query}")).await;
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

    let asked = asked(&tmdb).await;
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
    for bad in ["sort=popular", "service=8", "genre=Nonsense"] {
        admin
            .get(&format!("{TRENDING}?{bad}"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    for path in [LIST, POPULAR, TRENDING] {
        TestClient::new(&server.api_url)
            .get(path)
            .await
            .assert_status(StatusCode::UNAUTHORIZED);
    }
    let kids = kids_client(&server, "kid@test.com").await;
    for path in [
        LIST,
        POPULAR,
        TRENDING,
        "/api/v1/admin/discover/new/filters",
    ] {
        kids.get(path).await.assert_status(StatusCode::NOT_FOUND);
    }

    let filters: Value = admin.get(&format!("{LIST}/filters")).await.json();
    assert!(
        filters["genres"]
            .as_array()
            .unwrap()
            .contains(&json!("Horror"))
    );
    assert_eq!(filters["genre_kinds"]["Horror"], json!(["movie"]));
    assert_eq!(filters["genre_kinds"]["Reality"], json!(["tv"]));
    assert_eq!(filters["genre_kinds"]["Comedy"], json!(["movie", "tv"]));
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

type Asked = Vec<(String, std::collections::HashMap<String, String>)>;

async fn asked(tmdb: &MockServer) -> Asked {
    tmdb.received_requests()
        .await
        .unwrap()
        .iter()
        .map(|r| {
            (
                r.url.path().to_string(),
                r.url.query_pairs().into_owned().collect(),
            )
        })
        .collect()
}

#[tokio::test]
async fn popular_opens_on_what_its_row_shows_and_narrows_from_there() {
    let (server, tmdb) = server_with_tmdb().await;
    let unrated = json!({ "id": 2, "title": "Movie 2", "release_date": day(-30) });
    for (media, results) in [
        ("movie", vec![movie(1, 9000, 6.0), unrated]),
        ("tv", vec![show(3, 4000, 8.0)]),
    ] {
        Mock::given(path(format!("/discover/{media}")))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({ "total_pages": 1, "results": results })),
            )
            .mount(&tmdb)
            .await;
    }
    let client = server.admin_client();

    let body = list_at(&client, POPULAR, "").await;
    assert_eq!(titles(&body), ["Movie 1", "Show 3", "Movie 2"]);
    for (_, q) in asked(&tmdb).await {
        assert_eq!(q["sort_by"], "popularity.desc");
        assert_eq!(q["vote_count.gte"], "0");
        assert_eq!(q["with_original_language"], "en");
        for unasked in [
            "with_release_type",
            "primary_release_date.gte",
            "first_air_date.gte",
            "with_watch_providers",
        ] {
            assert!(!q.contains_key(unasked), "{unasked}: {q:?}");
        }
    }

    tmdb.reset().await;
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .mount(&tmdb)
        .await;
    list_at(
        &client,
        POPULAR,
        "sort=newest&days=365&service=8&genre=Comedy&min_score=6",
    )
    .await;
    let asked = asked(&tmdb).await;
    assert_eq!(asked.len(), 2, "{asked:?}");
    for (path, q) in &asked {
        let date = if path == "/discover/movie" {
            "primary_release_date"
        } else {
            "first_air_date"
        };
        assert_eq!(q["sort_by"], format!("{date}.desc"));
        assert_eq!(q[&format!("{date}.gte")], day(365));
        assert_eq!(q[&format!("{date}.lte")], day(0));
        assert_eq!(q["with_watch_providers"], "8");
        assert_eq!(q["with_genres"], "35");
        assert_eq!(q["vote_average.gte"], "6");
        assert_eq!(q["vote_count.gte"], "10", "unrated titles would swamp it");
    }
}

#[tokio::test]
async fn trending_is_narrowed_here_because_tmdb_cannot() {
    let (server, tmdb) = server_with_tmdb().await;
    let with = |mut title: Value, genre: u32, votes: u32| {
        title["genre_ids"] = json!([genre]);
        title["vote_count"] = json!(votes);
        title
    };
    for (media, page, results) in [
        (
            "movie",
            1,
            vec![
                with(movie(1, 10, 6.0), 27, 100),
                with(movie(2, 900, 8.0), 35, 5),
            ],
        ),
        ("movie", 2, vec![with(movie(3, 2, 7.5), 35, 600)]),
        ("tv", 1, vec![with(show(4, 20, 9.0), 35, 100)]),
    ] {
        Mock::given(path(format!("/trending/{media}/week")))
            .and(query_param("page", page.to_string()))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "total_pages": if media == "movie" { 2 } else { 1 }, "results": results
            })))
            .mount(&tmdb)
            .await;
    }
    let client = server.admin_client();

    for (query, expected) in [
        ("", vec!["Movie 1", "Show 4", "Movie 2", "Movie 3"]),
        ("type=movie", vec!["Movie 1", "Movie 2", "Movie 3"]),
        ("genre=Comedy", vec!["Movie 2", "Show 4", "Movie 3"]),
        ("genre=Horror", vec!["Movie 1"]),
        ("min_score=7", vec!["Movie 2", "Show 4", "Movie 3"]),
        ("min_votes=50", vec!["Movie 1", "Show 4", "Movie 3"]),
        ("days=30", vec!["Movie 1", "Show 4", "Movie 3"]),
    ] {
        let body = list_at(&client, TRENDING, query).await;
        assert_eq!(titles(&body), expected, "{query}");
        assert_eq!(body["next_cursor"], Value::Null, "{query}");
    }
}

#[tokio::test]
async fn trending_stops_after_ten_pages() {
    let (server, tmdb) = server_with_tmdb().await;
    Mock::given(path("/trending/movie/week"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "total_pages": 500, "results": (0..20).map(|i| movie(i, 1, 7.0)).collect::<Vec<_>>()
        })))
        .mount(&tmdb)
        .await;
    let body = list_at(&server.admin_client(), TRENDING, "type=movie&min_score=9").await;
    assert_eq!(body["items"], json!([]));
    assert_eq!(body["next_cursor"], Value::Null);
    assert_eq!(asked(&tmdb).await.len(), 10);
}

#[tokio::test]
async fn each_home_row_says_which_list_it_is_the_start_of() {
    let server = TestServer::start_api_only().await;
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "discover_streaming_services": [{ "id": 8, "name": "Netflix" }] }),
        )
        .await
        .assert_ok();
    let rows = [
        ("new_releases", json!({ "list": "new", "params": {} })),
        (
            "trending_tv",
            json!({ "list": "trending", "params": { "type": "tv" } }),
        ),
        (
            "popular_tv",
            json!({ "list": "popular", "params": { "type": "tv" } }),
        ),
        (
            "trending_movies",
            json!({ "list": "trending", "params": { "type": "movie" } }),
        ),
        (
            "popular_movies",
            json!({ "list": "popular", "params": { "type": "movie" } }),
        ),
        (
            "service_8",
            json!({ "list": "popular", "params": { "service": "8" } }),
        ),
    ];
    for (i, (key, _)) in rows.iter().enumerate() {
        kobbler_db::repositories::metadata_cache::set(
            &server.pool,
            "discover",
            key,
            &json!({ "title": key, "section_key": key, "sort_order": i, "items": [{
                "provider": "tmdb", "provider_id": "1", "media_type": "movie", "title": "Pick",
                "identifiers": {}
            }] }),
            OffsetDateTime::now_utc() + Duration::hours(1),
        )
        .await
        .unwrap();
    }
    let home: Value = server
        .admin_client()
        .get("/api/v1/admin/discover")
        .await
        .json();
    let sections = home["sections"].as_array().unwrap();
    assert_eq!(sections.len(), rows.len());
    for (section, (key, want)) in sections.iter().zip(rows) {
        assert_eq!(section["section_key"], key);
        assert_eq!(section["see_all"], want, "{key}");
    }
}

#[tokio::test]
async fn every_filter_reaches_the_lists_that_have_it() {
    let (server, tmdb) = server_with_tmdb().await;
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .mount(&tmdb)
        .await;
    let client = server.admin_client();
    let both = &["/discover/movie", "/discover/tv"][..];
    let (films, shows) = (&["/discover/movie"][..], &["/discover/tv"][..]);
    for (query, lists, key, want) in [
        ("keywords=9715,4565", both, "with_keywords", "9715|4565"),
        (
            "without_keywords=210024",
            both,
            "without_keywords",
            "210024",
        ),
        ("service=8,9", both, "with_watch_providers", "8|9"),
        ("language=ko", both, "with_original_language", "ko"),
        ("runtime_min=80", both, "with_runtime.gte", "80"),
        ("runtime_max=120", both, "with_runtime.lte", "120"),
        ("studio=41077", films, "with_companies", "41077"),
        ("certificate=PG-13", films, "certification", "PG-13"),
        ("network=49", shows, "with_networks", "49"),
        ("status=ended", shows, "with_status", "3"),
        (
            "type=movie&from=1990-01-01&to=1999-12-31",
            films,
            "primary_release_date.lte",
            "1999-12-31",
        ),
        (
            "type=tv&from=1990-01-01",
            shows,
            "first_air_date.gte",
            "1990-01-01",
        ),
    ] {
        tmdb.reset().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
            .mount(&tmdb)
            .await;
        list_at(&client, POPULAR, query).await;
        let mut asked = asked(&tmdb).await;
        asked.sort_by(|a, b| a.0.cmp(&b.0));
        assert_eq!(
            asked.iter().map(|(p, _)| p.as_str()).collect::<Vec<_>>(),
            lists,
            "{query}"
        );
        for (_, q) in &asked {
            assert_eq!(q[key], want, "{query}");
        }
    }
    for bad in [
        "keywords=heist",
        "status=paused",
        "from=yesterday",
        "language=korean",
        "certificate=PG%2613",
        "service=x",
        "owned=maybe",
    ] {
        client
            .get(&format!("{POPULAR}?{bad}"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    for bad in ["keywords=1", "studio=1", "runtime_max=90"] {
        client
            .get(&format!("{TRENDING}?{bad}"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn trending_can_be_todays_and_in_one_language() {
    let (server, tmdb) = server_with_tmdb().await;
    let spoken = |mut title: Value, language: &str| {
        title["original_language"] = json!(language);
        title
    };
    Mock::given(path("/trending/movie/day"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "total_pages": 1,
            "results": [spoken(movie(1, 1, 7.0), "en"), spoken(movie(2, 1, 7.0), "fr")]
        })))
        .mount(&tmdb)
        .await;
    let body = list_at(
        &server.admin_client(),
        TRENDING,
        "type=movie&window=day&language=fr",
    )
    .await;
    assert_eq!(titles(&body), ["Movie 2"]);
}

async fn own(server: &TestServer, kind: &str, tmdb_id: &str, with_file: bool) {
    let id = Uuid::now_v7();
    let ids = json!({ "tmdb_id": tmdb_id });
    if kind == "movie" {
        sqlx::query("INSERT INTO movies (id, title, identifiers) VALUES ($1, 'Owned', $2)")
            .bind(id)
            .bind(&ids)
            .execute(&server.pool)
            .await
            .unwrap();
        if with_file {
            sqlx::query("INSERT INTO movie_files (id, movie_id, file_path, format) VALUES (gen_random_uuid(), $1, $2, 'mkv')")
                .bind(id)
                .bind(format!("/m/{id}.mkv"))
                .execute(&server.pool)
                .await
                .unwrap();
        }
        return;
    }
    sqlx::query("INSERT INTO tv_shows (id, title, identifiers) VALUES ($1, 'Owned', $2)")
        .bind(id)
        .bind(&ids)
        .execute(&server.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn wanted_titles_are_left_out_everywhere_unless_asked_for() {
    let (server, tmdb) = server_with_tmdb().await;
    for (media, results) in [
        (
            "movie",
            (1..=3).map(|i| movie(i, i, 7.0)).collect::<Vec<_>>(),
        ),
        ("tv", (7..=9).map(|i| show(i, 1, 7.0)).collect()),
    ] {
        Mock::given(path_regex(format!(
            "^/(discover/{media}|trending/{media}/.*)$"
        )))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "total_pages": 1, "results": results
        })))
        .mount(&tmdb)
        .await;
    }
    own(&server, "movie", "1", false).await;
    own(&server, "tv", "7", false).await;
    own(&server, "tv", "8", false).await;
    for wanting in [
        "UPDATE movies SET want_status = 'searching' WHERE identifiers->>'tmdb_id' = '1'",
        "UPDATE tv_shows SET auto_want_mode = 'all' WHERE identifiers->>'tmdb_id' = '7'",
        "WITH se AS (INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
             SELECT gen_random_uuid(), id, '1', 1, false FROM tv_shows WHERE identifiers->>'tmdb_id' = '8'
             RETURNING id)
         INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, want_status)
         SELECT gen_random_uuid(), id, '1', 1, 'wanted' FROM se",
    ] {
        sqlx::query(wanting).execute(&server.pool).await.unwrap();
    }
    let client = server.admin_client();
    client
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "discover_hide_owned": false }),
        )
        .await
        .assert_ok();

    let sorted = |body: &Value| {
        let mut names = titles(body);
        names.sort();
        names
    };
    let left = ["Movie 2", "Movie 3", "Show 9"];
    assert_eq!(sorted(&list_at(&client, POPULAR, "").await), left);
    assert_eq!(sorted(&list_at(&client, POPULAR, "owned=hide").await), left);
    assert_eq!(
        sorted(&list_at(&client, POPULAR, "owned=show").await).len(),
        6
    );

    sync(&server).await;
    for (page, rows) in [
        ("/api/v1/admin/discover", "sections"),
        ("/api/v1/admin/discover/browse", "rows"),
    ] {
        let body: Value = client.get(page).await.json();
        let shown: BTreeSet<&str> = body[rows]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|row| row["items"].as_array().unwrap())
            .map(|item| item["title"].as_str().unwrap())
            .collect();
        assert_eq!(shown, BTreeSet::from(left), "{page}");
    }
}

#[tokio::test]
async fn a_genre_has_the_picture_of_a_title_that_is_mostly_that() {
    let (server, tmdb) = server_with_tmdb().await;
    let listed = |id: i64, genres: &[u32]| {
        json!({ "id": id, "title": format!("Movie {id}"), "genre_ids": genres,
                "backdrop_path": format!("/{id}.jpg"), "vote_count": 100 })
    };
    for (genre, results) in [
        ("27", vec![listed(1, &[53, 27]), listed(2, &[27, 53])]),
        ("53", vec![listed(2, &[27, 53]), listed(1, &[53, 27])]),
        ("37", vec![listed(2, &[37])]),
    ] {
        Mock::given(path("/discover/movie"))
            .and(query_param("with_genres", genre))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "total_pages": 1, "results": results
            })))
            .mount(&tmdb)
            .await;
    }
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .with_priority(9)
        .mount(&tmdb)
        .await;
    let client = server.admin_client();
    let filters = format!("{LIST}/filters");
    assert_eq!(
        client.get(&filters).await.json::<Value>()["genre_art"],
        json!({})
    );

    sync(&server).await;

    let art = |id: i64| {
        json!(kobbler_metadata::discover_art::art_url(&format!(
            "https://image.tmdb.org/t/p/w780/{id}.jpg"
        )))
    };
    assert_eq!(
        client.get(&filters).await.json::<Value>()["genre_art"],
        json!({ "Horror": art(2), "Thriller": art(1) }),
        "no title stands for two genres"
    );
}

#[tokio::test]
async fn titles_are_in_the_servers_language_unless_another_is_asked_for() {
    let (server, tmdb) = server_with_tmdb().await;
    let (en, ja) = (movie(1, 1, 7.0), {
        let mut ja = movie(2, 1, 7.0);
        ja["original_language"] = json!("ja");
        ja
    });
    let listed = |results: Vec<&Value>| {
        ResponseTemplate::new(200).set_body_json(json!({ "total_pages": 1, "results": results }))
    };
    for (language, found) in [("en", &en), ("ja", &ja)] {
        Mock::given(path("/discover/movie"))
            .and(query_param("with_original_language", language))
            .respond_with(listed(vec![found]))
            .with_priority(1)
            .mount(&tmdb)
            .await;
    }
    // TMDB can't narrow what is trending.
    Mock::given(path_regex("^/(discover|trending)/movie"))
        .respond_with(listed(vec![&en, &ja]))
        .mount(&tmdb)
        .await;
    Mock::given(path_regex("^/(discover|trending)/tv"))
        .respond_with(listed(vec![]))
        .mount(&tmdb)
        .await;
    let client = server.admin_client();
    let set = async |language: &str| {
        client
            .patch_json(
                "/api/v1/admin/config",
                &json!({ "discover_language": language }),
            )
            .await
    };
    let (english, japanese) = (vec!["Movie 1"], vec!["Movie 2"]);
    let both = vec!["Movie 1", "Movie 2"];

    for (usual, unasked) in [
        (None, &english),
        (Some("ja"), &japanese),
        (Some("any"), &both),
    ] {
        if let Some(usual) = usual {
            set(usual).await.assert_ok();
        }
        let filters: Value = client.get(&format!("{LIST}/filters")).await.json();
        assert_eq!(filters["default_language"], usual.unwrap_or("en"));
        for (query, want) in [
            ("", unasked),
            ("language=en", &english),
            ("language=ja", &japanese),
            ("language=any", &both),
        ] {
            for at in [LIST, POPULAR, TRENDING, UPCOMING] {
                let body = list_at(&client, at, query).await;
                assert_eq!(&titles(&body), want, "{at}?{query} with {usual:?}");
            }
            let browse = format!("/api/v1/admin/discover/browse?{query}");
            let rows: Value = client.get(&browse).await.json();
            for row in rows["rows"].as_array().unwrap() {
                assert_eq!(&titles(row), want, "{browse} with {usual:?}: {row}");
            }
        }
        // What a studio, network or subject has is wanted as it is, whatever the usual language.
        for (named, want) in [
            ("studio=10342", &both),
            ("keywords=210024", &both),
            ("studio=10342&language=ja", &japanese),
            ("studio=10342&language=en", &english),
            ("without_keywords=210024", unasked),
        ] {
            let body = list_at(&client, POPULAR, named).await;
            assert_eq!(&titles(&body), want, "{named} with {usual:?}");
        }
        sync(&server).await;
        let home: Value = client.get("/api/v1/admin/discover").await.json();
        let rows = home["sections"].as_array().unwrap();
        assert!(!rows.is_empty());
        for row in rows {
            assert_eq!(&titles(row), unasked, "Home with {usual:?}: {row}");
        }
    }

    assert_eq!(set("English").await.status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn a_new_language_or_country_fills_the_rows_of_home_again() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    for (change, syncs) in [
        (json!({ "discover_language": "ja" }), 1),
        (json!({ "discover_language": "ja" }), 1),
        (json!({ "discover_hide_owned": false }), 1),
        (json!({ "discover_region": "JP" }), 2),
    ] {
        client
            .patch_json("/api/v1/admin/config", &change)
            .await
            .assert_ok();
        let queued: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM job_status WHERE job_type = 'discover_sync'")
                .fetch_one(&server.pool)
                .await
                .unwrap();
        assert_eq!(queued, syncs, "{change}");
    }
}

async fn sync(server: &TestServer) {
    DiscoverSyncHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.storage_root(),
    )
    .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
    .await
    .unwrap();
}

#[tokio::test]
async fn titles_on_disk_are_left_out_unless_asked_for() {
    let (server, tmdb) = server_with_tmdb().await;
    for (media, results) in [
        (
            "movie",
            (1..=6).map(|i| movie(i, i, 7.0)).collect::<Vec<_>>(),
        ),
        ("tv", vec![show(9, 1, 7.0)]),
    ] {
        Mock::given(path(format!("/discover/{media}")))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "total_pages": 1, "results": results
            })))
            .mount(&tmdb)
            .await;
    }
    own(&server, "movie", "1", true).await;
    own(&server, "movie", "2", true).await;
    own(&server, "movie", "3", false).await;
    own(&server, "tv", "9", false).await;
    let client = server.admin_client();

    let body = list_at(&client, POPULAR, "limit=3").await;
    assert_eq!(
        titles(&body),
        ["Show 9", "Movie 3", "Movie 4"],
        "a page is full all the same"
    );
    let rest = list_at(
        &client,
        POPULAR,
        &format!("limit=3&cursor={}", body["next_cursor"].as_str().unwrap()),
    )
    .await;
    assert_eq!(titles(&rest), ["Movie 5", "Movie 6"]);

    let all = list_at(&client, POPULAR, "owned=show").await;
    assert_eq!(all["items"].as_array().unwrap().len(), 7);

    client
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "discover_hide_owned": false }),
        )
        .await
        .assert_ok();
    assert_eq!(
        list_at(&client, POPULAR, "").await["items"]
            .as_array()
            .unwrap()
            .len(),
        7
    );
    assert_eq!(
        list_at(&client, POPULAR, "owned=hide").await["items"]
            .as_array()
            .unwrap()
            .len(),
        5
    );
}

#[tokio::test]
async fn a_title_that_moves_to_the_next_page_while_reading_is_listed_once() {
    let (server, tmdb) = server_with_tmdb().await;
    type Title = fn(i64, i64, f64) -> Value;
    for (media, title) in [("movie", movie as Title), ("tv", show as Title)] {
        for (page, ids) in [(1, 1..=20), (2, 19..=37)] {
            Mock::given(path_regex(format!(
                "^/(discover/{media}|trending/{media}/.*)$"
            )))
            .and(query_param("page", page.to_string()))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "total_pages": 2,
                "results": ids.map(|i| title(i, 1, 7.0)).collect::<Vec<_>>()
            })))
            .mount(&tmdb)
            .await;
        }
    }
    own(&server, "movie", "1", true).await;
    let client = server.admin_client();
    sync(&server).await;

    let mut lists = vec![];
    for at in [LIST, POPULAR, TRENDING] {
        // The short page loses the owned film and reads on to fill its place.
        for limit in [20, 60] {
            let body = list_at(&client, at, &format!("type=movie&limit={limit}")).await;
            lists.push((format!("{at} {limit}"), titles(&body), limit.min(36)));
        }
    }
    for (at, rows) in [
        ("/api/v1/admin/discover", "sections"),
        ("/api/v1/admin/discover/browse", "rows"),
    ] {
        let body: Value = client.get(at).await.json();
        for row in body[rows].as_array().unwrap() {
            lists.push((format!("{at} {}", row["section_key"]), titles(row), 20));
        }
    }
    for (at, shown, len) in lists {
        let once: BTreeSet<&String> = shown.iter().collect();
        assert_eq!((shown.len(), once.len()), (len, len), "{at}: {shown:?}");
    }
}

#[tokio::test]
async fn keywords_and_studios_are_found_by_name_and_named_by_id() {
    let (server, tmdb) = server_with_tmdb().await;
    for (at, body) in [
        (
            "/search/keyword",
            json!({ "results": [{ "id": 10051, "name": "heist" }] }),
        ),
        (
            "/search/company",
            json!({ "results": [{ "id": 41077, "name": "A24" }] }),
        ),
        ("/keyword/10051", json!({ "id": 10051, "name": "heist" })),
        ("/company/41077", json!({ "id": 41077, "name": "A24" })),
    ] {
        Mock::given(path(at))
            .respond_with(ResponseTemplate::new(200).set_body_json(body))
            .mount(&tmdb)
            .await;
    }
    let client = server.admin_client();
    for (at, want) in [
        ("keywords?q=hei", json!([{ "id": 10051, "name": "heist" }])),
        ("studios?q=a2", json!([{ "id": 41077, "name": "A24" }])),
        (
            "keywords?ids=10051",
            json!([{ "id": 10051, "name": "heist" }]),
        ),
        ("studios?ids=41077", json!([{ "id": 41077, "name": "A24" }])),
        ("keywords", json!([])),
    ] {
        let body: Value = client
            .get(&format!("/api/v1/admin/discover/{at}"))
            .await
            .json();
        assert_eq!(body, want, "{at}");
    }
}

//! The discover rows of Home: which there are, in what order, and the ones people make themselves.

use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::discover_sync::DiscoverSyncHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const ROWS: &str = "/api/v1/admin/discover/rows";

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

fn field<'a>(rows: &'a Value, key: &str) -> Vec<&'a str> {
    rows.as_array()
        .unwrap()
        .iter()
        .map(|r| r[key].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn rows_can_be_reordered_hidden_and_added() {
    let (server, tmdb) = server_with_tmdb().await;
    Mock::given(path("/discover/movie"))
        .and(query_param("with_keywords", "10051"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "total_pages": 1, "results": [{ "id": 1, "title": "Heat", "release_date": "1995-12-15" }]
        })))
        .mount(&tmdb)
        .await;
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "total_pages": 1,
            "results": [{ "id": 5, "title": "Any", "name": "Any", "release_date": "2020-01-01",
                          "original_language": "en" }]
        })))
        .with_priority(10)
        .mount(&tmdb)
        .await;
    let admin = server.admin_client();

    let before: Value = admin.get(ROWS).await.json();
    assert_eq!(
        field(&before["rows"], "id"),
        [
            "new_releases",
            "trending_tv",
            "popular_tv",
            "trending_movies",
            "popular_movies"
        ]
    );

    let saved = admin
        .put_json(
            ROWS,
            &json!({ "rows": [
                { "title": "Heists", "list": "popular", "params": { "type": "movie", "keywords": "10051" } },
                { "id": "popular_movies" },
                { "id": "trending_tv", "hidden": true }
            ] }),
        )
        .await;
    saved.assert_ok();
    let saved: Value = saved.json();
    let custom = saved["rows"][0]["id"].as_str().unwrap().to_string();
    assert!(custom.starts_with("custom_"), "{saved}");
    assert_eq!(
        field(&saved["rows"], "id")[1..],
        [
            "popular_movies",
            "trending_tv",
            "new_releases",
            "popular_tv",
            "trending_movies"
        ],
        "rows left out keep their usual order after the rest"
    );

    sync(&server).await;
    let home: Value = admin.get("/api/v1/admin/discover").await.json();
    assert_eq!(
        field(&home["sections"], "section_key"),
        [
            custom.as_str(),
            "popular_movies",
            "popular_tv",
            "trending_movies"
        ],
        "New Releases found nothing recent and Trending TV is hidden"
    );
    let row = &home["sections"][0];
    assert_eq!(
        (&row["title"], &row["items"][0]["title"]),
        (&json!("Heists"), &json!("Heat"))
    );
    assert_eq!(
        row["see_all"],
        json!({ "list": "popular", "params": { "type": "movie", "keywords": "10051" } })
    );

    admin
        .put_json(ROWS, &json!({ "rows": [] }))
        .await
        .assert_ok();
    let reset: Value = admin.get(ROWS).await.json();
    assert_eq!(reset, before);
}

#[tokio::test]
async fn what_you_have_leaves_the_rows_and_others_take_its_place() {
    let (server, tmdb) = server_with_tmdb().await;
    for (page, ids) in [(1, 0..20), (2, 20..30)] {
        Mock::given(path("/discover/movie"))
            .and(query_param("sort_by", "popularity.desc"))
            .and(query_param("page", page.to_string()))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "total_pages": 2,
                "results": ids.map(|i| json!({ "id": i, "title": format!("M{i}") })).collect::<Vec<_>>()
            })))
            .mount(&tmdb)
            .await;
    }
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .with_priority(10)
        .mount(&tmdb)
        .await;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, identifiers) VALUES ($1, 'M0', '{\"tmdb_id\":\"0\"}')",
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
    sync(&server).await;
    let home: Value = server
        .admin_client()
        .get("/api/v1/admin/discover")
        .await
        .json();
    let items = field(&home["sections"][0]["items"], "title");
    assert_eq!(items.len(), 20);
    assert!(!items.contains(&"M0"), "{items:?}");
}

#[tokio::test]
async fn only_an_admin_arranges_them_and_nonsense_is_refused() {
    let (server, _tmdb) = server_with_tmdb().await;
    let admin = server.admin_client();
    for bad in [
        json!([{ "id": "nope" }]),
        json!([{ "title": "No list" }]),
        json!([{ "title": "", "list": "popular" }]),
        json!([{ "title": "X", "list": "best" }]),
        json!([{ "title": "X", "list": "trending", "params": { "studio": "1" } }]),
        json!([{ "id": "popular_tv" }, { "id": "popular_tv" }]),
    ] {
        admin
            .put_json(ROWS, &json!({ "rows": bad }))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    viewer
        .put_json(ROWS, &json!({ "rows": [] }))
        .await
        .assert_status(StatusCode::FORBIDDEN);
    TestClient::new(&server.api_url)
        .get(ROWS)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

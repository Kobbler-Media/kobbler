//! A Plex Media Server and plex.tv on one mock: three Home users, one library per token.

use super::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::plex_sync::PlexSyncHandler;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{header, method, path, query_param};
use wiremock::{Mock, MockServer, Request, ResponseTemplate};

pub const ADMIN_TOKEN: &str = "admin-token";
pub const MACHINE_ID: &str = "machine-1";
pub const OWNER: i64 = 100;
pub const PROTECTED: i64 = 200;
pub const PROTECTED_PIN: &str = "7139";
pub const OPEN: i64 = 300;
pub const PROTECTED_SERVER_TOKEN: &str = "server-200";

#[derive(Default, Clone)]
pub struct PlexLibrary {
    pub movies: Vec<Value>,
    pub shows: Vec<Value>,
    pub episodes: Vec<Value>,
}

pub fn movie(key: &str, file: &str, guids: &[&str]) -> Value {
    json!({
        "ratingKey": key,
        "Guid": guids.iter().map(|g| json!({ "id": g })).collect::<Vec<_>>(),
        "Media": [{ "Part": [{ "file": file }] }],
    })
}

pub fn show(key: &str, guids: &[&str]) -> Value {
    json!({
        "ratingKey": key,
        "Guid": guids.iter().map(|g| json!({ "id": g })).collect::<Vec<_>>(),
    })
}

pub fn episode(key: &str, show_key: &str, season: i64, number: i64, file: &str) -> Value {
    json!({
        "ratingKey": key,
        "grandparentRatingKey": show_key,
        "parentIndex": season,
        "index": number,
        "Media": [{ "Part": [{ "file": file }] }],
    })
}

pub fn watched(mut item: Value, days_ago: i64) -> Value {
    item["viewCount"] = json!(1);
    item["lastViewedAt"] = json!(unix_days_ago(days_ago));
    item
}

pub fn part_watched(mut item: Value, seconds: u64, days_ago: i64) -> Value {
    item["viewOffset"] = json!(seconds * 1000);
    item["lastViewedAt"] = json!(unix_days_ago(days_ago));
    item
}

fn unix_days_ago(days: i64) -> i64 {
    (time::OffsetDateTime::now_utc() - time::Duration::days(days)).unix_timestamp()
}

fn container(metadata: &[Value]) -> Value {
    json!({ "MediaContainer": { "size": metadata.len(), "totalSize": metadata.len(), "Metadata": metadata } })
}

/// Replaces everything the mock serves: plex.tv's Home users and token exchange, and the
/// server's library as `token` sees it.
pub async fn serve(mock: &MockServer, token: &str, library: &PlexLibrary) {
    mock.reset().await;
    Mock::given(method("GET"))
        .and(path("/identity"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "MediaContainer": { "machineIdentifier": MACHINE_ID } })),
        )
        .mount(mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v2/home/users"))
        .and(header("X-Plex-Token", ADMIN_TOKEN))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "users": [
            { "id": OWNER, "uuid": "uuid-100", "title": "owner", "admin": true, "protected": true },
            { "id": PROTECTED, "uuid": "uuid-200", "title": "Dark eye", "admin": false, "protected": true },
            { "id": OPEN, "uuid": "uuid-300", "title": "Harrison", "admin": false, "protected": false },
        ] })))
        .mount(mock)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v2/home/users/uuid-200/switch"))
        .and(query_param("pin", PROTECTED_PIN))
        .respond_with(
            ResponseTemplate::new(201).set_body_json(json!({ "authToken": "plex-tv-200" })),
        )
        .mount(mock)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v2/home/users/uuid-300/switch"))
        .respond_with(
            ResponseTemplate::new(201).set_body_json(json!({ "authToken": "plex-tv-300" })),
        )
        .mount(mock)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v2/home/users/uuid-200/switch"))
        .respond_with(ResponseTemplate::new(403))
        .mount(mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v2/resources"))
        .and(header("X-Plex-Token", "plex-tv-200"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([
            { "clientIdentifier": "someone-elses", "accessToken": "wrong" },
            { "clientIdentifier": MACHINE_ID, "accessToken": PROTECTED_SERVER_TOKEN },
        ])))
        .mount(mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v2/resources"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([])))
        .mount(mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/library/sections"))
        .and(header("X-Plex-Token", token))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "MediaContainer": {
            "Directory": [
                { "key": "1", "type": "movie" },
                { "key": "2", "type": "show" },
                { "key": "3", "type": "artist" },
            ]
        } })),
        )
        .mount(mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/library/sections"))
        .respond_with(ResponseTemplate::new(401))
        .mount(mock)
        .await;
    for (section, kind, items) in [
        ("1", "1", &library.movies),
        ("2", "2", &library.shows),
        ("2", "4", &library.episodes),
    ] {
        Mock::given(method("GET"))
            .and(path(format!("/library/sections/{section}/all")))
            .and(query_param("type", kind))
            .and(header("X-Plex-Token", token))
            .respond_with(ResponseTemplate::new(200).set_body_json(container(items)))
            .mount(mock)
            .await;
    }
    for call in ["/:/scrobble", "/:/unscrobble", "/:/progress"] {
        Mock::given(method("GET"))
            .and(path(call))
            .respond_with(ResponseTemplate::new(200))
            .mount(mock)
            .await;
    }
}

/// Server whose plex.tv points at the mock, with the mock connected as its Plex server.
pub async fn connected_server() -> (TestServer, MockServer) {
    let mock = MockServer::start().await;
    let uri = mock.uri();
    let server = TestServer::start_api_only_with(|c| c.plex_tv_url = uri).await;
    serve(&mock, ADMIN_TOKEN, &PlexLibrary::default()).await;
    server
        .admin_client()
        .put_json(
            "/api/v1/admin/plex/server",
            &json!({ "base_url": mock.uri(), "token": ADMIN_TOKEN }),
        )
        .await
        .assert_ok();
    (server, mock)
}

/// A full sync of everyone, as "Sync now" runs it.
pub async fn run_sync(server: &TestServer) -> Value {
    run_sync_job(server, json!({ "everyone": true })).await
}

/// The frequent scheduled check, which syncs only the people who are due.
pub async fn run_due_sync(server: &TestServer) -> Value {
    run_sync_job(server, json!({})).await
}

async fn run_sync_job(server: &TestServer, payload: Value) -> Value {
    PlexSyncHandler::new(server.pool.clone(), server.nats_publisher.clone())
        .execute(Uuid::now_v7(), payload, CancellationToken::new())
        .await
        .unwrap()
}

/// The Plex timeline calls the sync made, as (call, ratingKey, token, time).
pub async fn timeline_calls(mock: &MockServer) -> Vec<(String, String, String, Option<String>)> {
    mock.received_requests()
        .await
        .unwrap_or_default()
        .iter()
        .filter(|r| r.url.path().starts_with("/:/"))
        .map(|r: &Request| {
            let q = |k: &str| {
                r.url
                    .query_pairs()
                    .find(|(n, _)| n == k)
                    .map(|(_, v)| v.to_string())
            };
            (
                r.url.path().to_string(),
                q("key").unwrap_or_default(),
                r.headers
                    .get("X-Plex-Token")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or_default()
                    .to_string(),
                q("time"),
            )
        })
        .collect()
}

//! Settings search: the catalogue the web app renders, searched through
//! Meilisearch with typo tolerance, and filtered by role.

use crate::common::*;
use reqwest::StatusCode;
use serde_json::Value;
use std::sync::Arc;

async fn meili_server() -> TestServer {
    let url =
        std::env::var("MEILI_URL_TEST").unwrap_or_else(|_| "http://localhost:7701".to_string());
    let meili = Arc::new(kobbler_search::search::MeiliState::new(&url, "test-master-key").unwrap());
    kobbler_search::search::SearchBackend::init_indexes(meili.as_ref())
        .await
        .unwrap();
    TestServer::start_api_only_with_search(meili).await
}

/// Meilisearch indexes in the background, so poll until the query answers.
async fn hits(client: &TestClient, q: &str, want: impl Fn(&[Value]) -> bool) -> Vec<Value> {
    let mut last = Vec::new();
    for _ in 0..100 {
        let resp = client
            .get(&format!("/api/v1/admin/settings/search?q={q}"))
            .await;
        resp.assert_ok();
        last = resp.json::<Value>()["hits"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        if want(&last) {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    last
}

fn paths(hits: &[Value]) -> Vec<&str> {
    hits.iter().filter_map(|h| h["path"].as_str()).collect()
}

#[tokio::test]
async fn typo_finds_the_playback_conversion_settings() {
    let server = meili_server().await;
    let found = hits(&server.admin_client(), "trnscode", |h| {
        paths(h).contains(&"/settings/playback?find=transcoding")
    })
    .await;
    assert!(
        paths(&found).contains(&"/settings/playback?find=transcoding"),
        "{found:#?}"
    );
    let hw = found
        .iter()
        .find(|h| h["key"] == "hw_encoder")
        .expect("the hardware encoder setting is found by its alias");
    assert_eq!(hw["path"], "/settings/playback?find=hw_encoder");
    assert_eq!(hw["group_label"], "Playback");
    assert_eq!(hw["admin_only"], true);
}

#[tokio::test]
async fn members_only_find_their_own_settings() {
    let server = meili_server().await;
    let member = create_user_client(&server, "member@test.local", "viewer").await;

    let own = hits(&member, "pasword", |h| !h.is_empty()).await;
    assert!(paths(&own).contains(&"/profile?find=security"), "{own:#?}");

    // Wait until the admin sees the hits, so an empty member answer is the filter at work.
    hits(&server.admin_client(), "trnscode", |h| !h.is_empty()).await;
    let admin_only = hits(&member, "trnscode", |_| true).await;
    assert!(
        admin_only.iter().all(|h| h["admin_only"] == false),
        "{admin_only:#?}"
    );
}

#[tokio::test]
async fn without_meilisearch_plain_matches_still_work() {
    let server = TestServer::start_api_only().await;
    let found = hits(&server.admin_client(), "transcode", |h| !h.is_empty()).await;
    assert!(
        paths(&found).contains(&"/settings/playback?find=transcoding"),
        "{found:#?}"
    );

    let member = create_user_client(&server, "member@test.local", "viewer").await;
    let mine = hits(&member, "transcode", |_| true).await;
    assert!(mine.iter().all(|h| h["admin_only"] == false), "{mine:#?}");
}

#[tokio::test]
async fn settings_search_needs_a_query_and_a_session() {
    let server = TestServer::start_api_only().await;
    TestClient::new(&server.api_url)
        .get("/api/v1/admin/settings/search?q=transcode")
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    server
        .admin_client()
        .get("/api/v1/admin/settings/search?q=%20")
        .await
        .assert_status(StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn every_catalogue_field_is_a_config_key_the_settings_page_can_read() {
    let server = TestServer::start_api_only().await;
    let resp = server.admin_client().get("/api/v1/admin/config").await;
    resp.assert_ok();
    let config: Value = resp.json();
    for doc in kobbler_search::settings_catalog::documents() {
        if let Some(key) = &doc.key {
            assert!(config.get(key).is_some(), "{key} is not a config key");
        }
    }
}

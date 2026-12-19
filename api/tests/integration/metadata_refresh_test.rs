//! Keeping library metadata fresh cheaply: each title is refreshed on a
//! schedule set by whether it can still change, and an expired provider
//! response is revalidated with its ETag rather than fetched again.

use crate::common::*;
use kobbler_db::repositories::tv_shows;
use kobbler_metadata::video_metadata::VideoProviderRegistry;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const ETAG: &str = "W/\"season-v1\"";

fn season_payload() -> Value {
    json!({
        "season_number": 1,
        "name": "Season 1",
        "air_date": "2026-01-04",
        "overview": "",
        "poster_path": null,
        "episodes": [{
            "id": 7001,
            "episode_number": 1,
            "name": "Pilot",
            "overview": "",
            "air_date": "2026-01-04",
            "runtime": 42,
            "still_path": null,
            "guest_stars": [],
            "crew": []
        }]
    })
}

async fn configure_tmdb(server: &TestServer, mock: &MockServer) {
    sqlx::query(
        "UPDATE video_metadata_providers
         SET config = jsonb_build_object('api_key', 'test-tmdb-key', 'base_url', $1::text),
             enabled = true
         WHERE provider_type = 'tmdb'",
    )
    .bind(mock.uri())
    .execute(&server.pool)
    .await
    .expect("configure tmdb");
}

async fn expire_cache(server: &TestServer) {
    sqlx::query("UPDATE metadata_cache SET expires_at = NOW() - INTERVAL '1 minute'")
        .execute(&server.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn an_expired_season_is_revalidated_instead_of_refetched() {
    let server = TestServer::start_api_only().await;
    let mock = MockServer::start().await;
    configure_tmdb(&server, &mock).await;

    Mock::given(method("GET"))
        .and(path("/tv/9001/season/1"))
        .and(header("if-none-match", ETAG))
        .respond_with(ResponseTemplate::new(304).insert_header("etag", ETAG))
        .with_priority(1)
        .expect(1)
        .mount(&mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/tv/9001/season/1"))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("etag", ETAG)
                .set_body_json(season_payload()),
        )
        .expect(1)
        .mount(&mock)
        .await;

    let registry = VideoProviderRegistry::new(server.pool.clone());
    let first = registry
        .get_season("tmdb", "9001", 1)
        .await
        .expect("first fetch");

    expire_cache(&server).await;
    let second = registry
        .get_season("tmdb", "9001", 1)
        .await
        .expect("revalidated fetch");
    assert_eq!(second.episodes.len(), first.episodes.len());
    assert_eq!(second.episodes[0].title.as_deref(), Some("Pilot"));

    let fresh: bool = sqlx::query_scalar(
        "SELECT expires_at > NOW() FROM metadata_cache WHERE query_key = 'video_season:tmdb:9001:s1'",
    )
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert!(fresh, "a 304 keeps the held response for another term");
}

#[tokio::test]
async fn a_changed_season_replaces_the_held_response() {
    let server = TestServer::start_api_only().await;
    let mock = MockServer::start().await;
    configure_tmdb(&server, &mock).await;

    let mut renamed = season_payload();
    renamed["episodes"][0]["name"] = json!("The Real Pilot");
    Mock::given(method("GET"))
        .and(path("/tv/9001/season/1"))
        .and(header("if-none-match", ETAG))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("etag", "W/\"season-v2\"")
                .set_body_json(renamed),
        )
        .with_priority(1)
        .mount(&mock)
        .await;
    Mock::given(method("GET"))
        .and(path("/tv/9001/season/1"))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("etag", ETAG)
                .set_body_json(season_payload()),
        )
        .mount(&mock)
        .await;

    let registry = VideoProviderRegistry::new(server.pool.clone());
    registry
        .get_season("tmdb", "9001", 1)
        .await
        .expect("first fetch");
    expire_cache(&server).await;
    let second = registry
        .get_season("tmdb", "9001", 1)
        .await
        .expect("second fetch");
    assert_eq!(second.episodes[0].title.as_deref(), Some("The Real Pilot"));

    let etag: Option<String> = sqlx::query_scalar(
        "SELECT etag FROM metadata_cache WHERE query_key = 'video_season:tmdb:9001:s1'",
    )
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert_eq!(etag.as_deref(), Some("W/\"season-v2\""));
}

#[tokio::test]
async fn a_provider_error_is_not_mistaken_for_an_unchanged_title() {
    let server = TestServer::start_api_only().await;
    let mock = MockServer::start().await;
    configure_tmdb(&server, &mock).await;
    Mock::given(method("GET"))
        .and(path("/tv/9001/season/1"))
        .respond_with(ResponseTemplate::new(500))
        .mount(&mock)
        .await;

    let registry = VideoProviderRegistry::new(server.pool.clone());
    assert!(registry.get_season("tmdb", "9001", 1).await.is_err());
}

async fn library_show(server: &TestServer, category: &str, status: &str, mode: &str) -> Uuid {
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/tv/shows",
            &json!({ "title": format!("{status} {mode}") }),
        )
        .await;
    resp.assert_success();
    let id: Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    sqlx::query(
        "UPDATE tv_shows SET content_category = $2, status = $3, auto_want_mode = $4 WHERE id = $1",
    )
    .bind(id)
    .bind(category)
    .bind(status)
    .bind(mode)
    .execute(&server.pool)
    .await
    .unwrap();
    id
}

#[tokio::test]
async fn the_refresh_schedule_follows_whether_a_title_can_still_change() {
    let server = TestServer::start_api_only().await;

    // (category, status, want mode, hours since last refresh, paused, due)
    let cases = [
        ("tv", "continuing", "none", None, false, true),
        ("tv", "continuing", "none", Some(2), false, false),
        ("tv", "continuing", "none", Some(25), false, true),
        ("tv", "ended", "none", Some(25), false, false),
        ("tv", "ended", "all", Some(24 * 20), false, false),
        ("tv", "canceled", "none", Some(24 * 31), false, true),
        ("sport", "continuing", "new_only", Some(1), false, true),
        ("sport", "continuing", "none", Some(1), false, false),
        ("tv", "continuing", "all", None, true, false),
    ];

    let mut ids = Vec::new();
    for (category, status, mode, hours, paused, _) in cases {
        let id = library_show(&server, category, status, mode).await;
        sqlx::query(
            "UPDATE tv_shows SET refresh_paused = $2,
                 metadata_refreshed_at = CASE WHEN $3::int IS NULL THEN NULL
                                              ELSE NOW() - make_interval(hours => $3::int) END
             WHERE id = $1",
        )
        .bind(id)
        .bind(paused)
        .bind(hours)
        .execute(&server.pool)
        .await
        .unwrap();
        ids.push(id);
    }

    let due: Vec<Uuid> = tv_shows::list_due_for_refresh(&server.pool)
        .await
        .unwrap()
        .into_iter()
        .map(|s| s.id)
        .collect();
    for (case, id) in cases.iter().zip(&ids) {
        assert_eq!(due.contains(id), case.5, "{case:?}");
    }
}

#[tokio::test]
async fn a_refresh_records_the_providers_status_for_the_next_schedule() {
    let server = TestServer::start_api_only().await;
    let id = library_show(&server, "tv", "continuing", "none").await;

    tv_shows::mark_refreshed(&server.pool, id, Some("Ended".to_string()))
        .await
        .unwrap();

    let (status, refreshed): (Option<String>, bool) = sqlx::query_as(
        "SELECT status, metadata_refreshed_at IS NOT NULL FROM tv_shows WHERE id = $1",
    )
    .bind(id)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert_eq!(status.as_deref(), Some("ended"));
    assert!(refreshed);
}

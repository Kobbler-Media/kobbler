//! One search across every metadata provider, with the same title from several
//! providers folded into one result.

use crate::common::*;
use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::metadata::MetadataResult;
use reqwest::StatusCode;
use serde_json::{Value, json};
use time::{Duration, OffsetDateTime};
use uuid::Uuid;

async fn only_providers(server: &TestServer, table: &str, enabled: &[&str]) {
    sqlx::query(sqlx::AssertSqlSafe(format!(
        "UPDATE {table} SET enabled = provider_type = ANY($1)"
    )))
    .bind(enabled.iter().map(|s| s.to_string()).collect::<Vec<_>>())
    .execute(&server.pool)
    .await
    .unwrap();
}

async fn seed(server: &TestServer, provider: &str, key: &str, results: Value) {
    metadata_cache::set(
        &server.pool,
        provider,
        key,
        &results,
        OffsetDateTime::now_utc() + Duration::days(1),
    )
    .await
    .unwrap();
}

async fn seed_video(server: &TestServer) {
    only_providers(server, "video_metadata_providers", &["tmdb", "tvdb"]).await;
    seed(
        server,
        "tmdb",
        "video_tv:severance",
        json!([{
            "provider": "tmdb", "provider_id": "95396", "title": "Severance", "year": 2022,
            "network": "Apple TV+", "description": "Office workers split their memories.",
            "poster_url": "https://img.example/tmdb-sev.jpg",
            "identifiers": {"tmdb_id": "95396", "imdb_id": "tt11280740"}
        }]),
    )
    .await;
    seed(
        server,
        "tvdb",
        "video_tv:severance",
        json!([{
            "provider": "tvdb", "provider_id": "371980", "title": "Severance", "year": 2022,
            "identifiers": {"tvdb_id": "371980", "imdb_id": "tt11280740"}
        }]),
    )
    .await;
    seed(
        server,
        "tmdb",
        "video_movie:severance",
        json!([{
            "provider": "tmdb", "provider_id": "9846", "title": "Severance", "year": 2006,
            "identifiers": {"tmdb_id": "9846"}
        }]),
    )
    .await;
}

async fn search(client: &TestClient, qs: &str) -> Value {
    let resp = client
        .get(&format!("/api/v1/admin/identify/search?{qs}"))
        .await;
    resp.assert_ok();
    resp.json()
}

fn providers(r: &Value) -> Vec<&str> {
    r["sources"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["provider"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn video_search_folds_the_same_title_from_each_provider() {
    let server = TestServer::start_api_only().await;
    seed_video(&server).await;
    let show_id = Uuid::now_v7();
    sqlx::query("INSERT INTO tv_shows (id, title, identifiers) VALUES ($1, 'Severance', '{\"tmdb_id\":\"95396\"}')")
        .bind(show_id)
        .execute(&server.pool)
        .await
        .unwrap();

    let body = search(&server.admin_client(), "q=Severance&domain=video").await;
    let results = body["results"].as_array().unwrap();
    assert_eq!(results.len(), 2, "{body}");

    let show = results.iter().find(|r| r["kind"] == "tv").unwrap();
    assert_eq!(show["title"], "Severance");
    assert_eq!(show["year"], 2022);
    assert_eq!(providers(show), vec!["tmdb", "tvdb"]);
    assert_eq!(
        show["identifiers"],
        json!({"tmdb_id": "95396", "tvdb_id": "371980", "imdb_id": "tt11280740"})
    );
    assert_eq!(show["art"], "https://img.example/tmdb-sev.jpg");
    assert_eq!(show["byline"], "Apple TV+");
    assert_eq!(show["library_id"], show_id.to_string());
    assert_eq!(show["sources"][1]["provider_id"], "371980");

    let movie = results.iter().find(|r| r["kind"] == "movie").unwrap();
    assert_eq!(movie["year"], 2006);
    // Only TMDB searches movies; TVDB answers for shows alone.
    assert_eq!(providers(movie), vec!["tmdb"]);
    assert!(movie["library_id"].is_null());

    let ids: Vec<&str> = body["providers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, vec!["tmdb", "tvdb"]);
}

#[tokio::test]
async fn video_search_filters_by_type_year_and_source() {
    let server = TestServer::start_api_only().await;
    seed_video(&server).await;
    let c = server.admin_client();

    let movies = search(&c, "q=Severance&domain=video&type=movie").await;
    assert_eq!(movies["results"].as_array().unwrap().len(), 1);
    assert_eq!(movies["results"][0]["kind"], "movie");

    let y = search(&c, "q=Severance&domain=video&year=2022").await;
    assert_eq!(y["results"].as_array().unwrap().len(), 1);
    assert_eq!(y["results"][0]["kind"], "tv");

    let tvdb = search(&c, "q=Severance&domain=video&sources=tvdb").await;
    for r in tvdb["results"].as_array().unwrap() {
        assert_eq!(providers(r), vec!["tvdb"], "{tvdb}");
    }
}

#[tokio::test]
async fn sports_search_finds_leagues_and_says_which_are_followed() {
    let server = TestServer::start_api_only().await;
    only_providers(
        &server,
        "video_metadata_providers",
        &["tmdb", "thesportsdb"],
    )
    .await;
    seed(
        &server,
        "thesportsdb",
        "video_tv:formula 1",
        json!([{
            "provider": "thesportsdb", "provider_id": "4370", "title": "Formula 1",
            "network": "Motorsport", "identifiers": {}
        }]),
    )
    .await;
    seed(
        &server,
        "tmdb",
        "video_tv:formula 1",
        json!([{
            "provider": "tmdb", "provider_id": "87083", "title": "Formula 1: Drive to Survive",
            "identifiers": {"tmdb_id": "87083"}
        }]),
    )
    .await;
    let league = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_shows (id, title, content_category, identifiers)
         VALUES ($1, 'Formula 1', 'sport', '{\"thesportsdb\":\"4370\"}')",
    )
    .bind(league)
    .execute(&server.pool)
    .await
    .unwrap();
    let c = server.admin_client();

    for qs in ["domain=sports", "domain=sports&type=league"] {
        let body = search(&c, &format!("q=Formula%201&{qs}")).await;
        let results = body["results"].as_array().unwrap();
        assert_eq!(results.len(), 1, "{body}");
        assert_eq!(results[0]["kind"], "league");
        assert_eq!(results[0]["sources"][0]["provider_id"], "4370");
        assert_eq!(results[0]["library_id"], league.to_string());
        assert_eq!(body["providers"].as_array().unwrap().len(), 1);
    }
    let video = search(&c, "q=Formula%201&domain=video").await;
    assert_eq!(video["results"].as_array().unwrap().len(), 1, "{video}");
    assert_eq!(video["results"][0]["kind"], "tv");
}

#[tokio::test]
async fn book_search_folds_editions_that_share_an_isbn() {
    let server = TestServer::start_api_only().await;
    only_providers(&server, "metadata_providers", &["hardcover", "openlibrary"]).await;
    let book = |provider: &str, id: &str, title: &str, isbn: &str| {
        let mut r = MetadataResult::new(provider, title.into());
        r.authors = vec!["Andy Weir".into()];
        r.isbn = Some(isbn.into());
        r.external_id = Some(id.into());
        r.publish_date = Some("2021-05-04".into());
        r.confidence = 0.9;
        r
    };
    let key = "title:project hail mary";
    seed(
        &server,
        "hardcover",
        key,
        serde_json::to_value(vec![book(
            "hardcover",
            "hc-1",
            "Project Hail Mary",
            "9780593135204",
        )])
        .unwrap(),
    )
    .await;
    seed(
        &server,
        "openlibrary",
        key,
        serde_json::to_value(vec![
            book("openlibrary", "OL1W", "Project Hail Mary", "9780593135204"),
            book("openlibrary", "OL2W", "Proyecto Hail Mary", "9788466671095"),
        ])
        .unwrap(),
    )
    .await;

    let body = search(
        &server.admin_client(),
        "q=Project%20Hail%20Mary&domain=books",
    )
    .await;
    let results = body["results"].as_array().unwrap();
    assert_eq!(results.len(), 2, "{body}");
    let b = &results[0];
    assert_eq!(b["kind"], "book");
    assert_eq!(providers(b), vec!["hardcover", "openlibrary"]);
    assert_eq!(b["identifiers"]["isbn"], "9780593135204");
    assert_eq!(b["identifiers"]["hardcover_id"], "hc-1");
    assert_eq!(b["identifiers"]["openlibrary_id"], "OL1W");
    assert_eq!(b["byline"], "Andy Weir");
    assert_eq!(b["year"], 2021);
    assert_eq!(results[1]["title"], "Proyecto Hail Mary");

    let names: Vec<&str> = body["providers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["id"].as_str().unwrap())
        .collect();
    assert_eq!(names, vec!["hardcover", "openlibrary"]);
}

#[tokio::test]
async fn an_asin_finds_the_audiobook_recording() {
    let server = TestServer::start_api_only().await;
    only_providers(&server, "metadata_providers", &["hardcover", "audnexus"]).await;
    let mut audio = MetadataResult::new("audnexus", "Project Hail Mary".into());
    audio.authors = vec!["Andy Weir".into()];
    audio.narrator = Some("Ray Porter".into());
    audio.duration_seconds = Some(58_200);
    audio.asin = Some("B08G9PRS1K".into());
    audio.external_id = Some("B08G9PRS1K".into());
    audio.confidence = 0.8;
    seed(
        &server,
        "audnexus",
        "asin:B08G9PRS1K",
        serde_json::to_value(vec![audio]).unwrap(),
    )
    .await;

    let body = search(
        &server.admin_client(),
        "q=b08g9prs1k&domain=books&type=audiobook",
    )
    .await;
    let results = body["results"].as_array().unwrap();
    assert_eq!(results.len(), 1, "{body}");
    assert_eq!(results[0]["kind"], "audiobook");
    assert_eq!(results[0]["narrator"], "Ray Porter");
    assert_eq!(results[0]["duration_seconds"], 58_200);
    assert_eq!(results[0]["identifiers"]["asin"], "B08G9PRS1K");
}

#[tokio::test]
async fn search_rejects_bad_queries() {
    let server = TestServer::start_api_only().await;
    let c = server.admin_client();
    for qs in [
        "domain=video",
        "q=&domain=video",
        "q=x&domain=music",
        "q=x&domain=video&type=book",
        "q=x&domain=video&type=league",
        "q=x&domain=sports&type=tv",
        "q=x&domain=video&year=abc",
    ] {
        let resp = c.get(&format!("/api/v1/admin/identify/search?{qs}")).await;
        assert_eq!(resp.status, StatusCode::BAD_REQUEST, "{qs}");
    }
}

#[tokio::test]
async fn search_is_for_contributors_and_admins() {
    let server = TestServer::start_api_only().await;
    seed_video(&server).await;
    let path = "q=Severance&domain=video";
    let contributor = create_user_client(&server, "c@identify.test", "contributor").await;
    assert_eq!(
        search(&contributor, path).await["results"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    create_user_client(&server, "v@identify.test", "viewer")
        .await
        .get(&format!("/api/v1/admin/identify/search?{path}"))
        .await
        .assert_status(StatusCode::FORBIDDEN);
    server
        .api_client()
        .get(&format!("/api/v1/admin/identify/search?{path}"))
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

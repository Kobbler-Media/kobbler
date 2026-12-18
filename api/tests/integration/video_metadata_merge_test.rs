use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

const MERGE: &str = "/api/v1/admin/video-metadata/merge";

fn movie(provider: &str, title: &str, year: u16, runtime: u32, genres: &[&str]) -> Value {
    json!({
        "provider": provider,
        "external_id": format!("{provider}-1"),
        "title": title,
        "year": year,
        "runtime": runtime,
        "description": format!("{provider} overview"),
        "poster_url": format!("https://{provider}.example/poster.jpg"),
        "rating": null,
        "rating_count": null,
        "genres": genres,
        "identifiers": { format!("{provider}_id"): "1" },
        "network": null,
    })
}

fn two_movies() -> Value {
    json!([
        movie("tmdb", "Heat", 1995, 170, &["Crime"]),
        movie("tvdb", "Heat (1995)", 1996, 171, &["Drama"]),
    ])
}

#[tokio::test]
async fn picks_choose_each_field_from_the_named_source() {
    let server = TestServer::start_api_only().await;
    let resp = server
        .admin_client()
        .post_json(
            MERGE,
            &json!({
                "type": "movie",
                "results": two_movies(),
                "picks": { "year": "tvdb", "runtime": "tvdb", "poster_url": "tvdb", "genres": "tvdb" }
            }),
        )
        .await;
    resp.assert_status(StatusCode::OK);
    let merged: Value = resp.json();
    assert_eq!(
        merged["title"], "Heat",
        "unpicked fields follow priority order"
    );
    assert_eq!(merged["description"], "tmdb overview");
    assert_eq!(merged["year"], 1996);
    assert_eq!(merged["runtime"], 171);
    assert_eq!(merged["poster_url"], "https://tvdb.example/poster.jpg");
    assert_eq!(
        merged["genres"],
        json!(["Drama"]),
        "picked genres replace the union"
    );
    assert_eq!(merged["identifiers"]["tmdb_id"], "1");
    assert_eq!(merged["identifiers"]["tvdb_id"], "1");
}

#[tokio::test]
async fn without_picks_the_first_source_wins_and_genres_are_unioned() {
    let server = TestServer::start_api_only().await;
    let resp = server
        .admin_client()
        .post_json(MERGE, &json!({ "type": "movie", "results": two_movies() }))
        .await;
    resp.assert_status(StatusCode::OK);
    let merged: Value = resp.json();
    assert_eq!(merged["year"], 1995);
    assert_eq!(merged["runtime"], 170);
    assert_eq!(merged["genres"], json!(["Crime", "Drama"]));
}

#[tokio::test]
async fn tv_picks_work_too() {
    let server = TestServer::start_api_only().await;
    let show = |provider: &str, network: &str| {
        json!({
            "provider": provider, "external_id": "9", "title": "Lost", "year": 2004,
            "status": "ended", "description": null, "poster_url": null, "network": network,
            "rating": null, "rating_count": null, "genres": [], "identifiers": {},
            "runtime": if provider == "tvmaze" { json!(42) } else { Value::Null },
        })
    };
    let resp = server
        .admin_client()
        .post_json(
            MERGE,
            &json!({
                "type": "tv",
                "results": [show("tmdb", "ABC"), show("tvmaze", "ABC Studios")],
                "picks": { "network": "tvmaze" }
            }),
        )
        .await;
    resp.assert_status(StatusCode::OK);
    let merged: Value = resp.json();
    assert_eq!(merged["network"], "ABC Studios");
    assert_eq!(
        merged["runtime"], 42,
        "a gap is filled from the next source"
    );
}

#[tokio::test]
async fn a_pick_naming_a_missing_source_or_unknown_field_is_rejected() {
    let server = TestServer::start_api_only().await;
    for picks in [json!({ "title": "omdb" }), json!({ "shoe_size": "tmdb" })] {
        server
            .admin_client()
            .post_json(
                MERGE,
                &json!({ "type": "movie", "results": two_movies(), "picks": picks }),
            )
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn merging_needs_a_contributor() {
    let server = TestServer::start_api_only().await;
    let body = json!({ "type": "movie", "results": two_movies() });

    let contributor = create_user_client(&server, "merge-contrib@test.com", "contributor").await;
    contributor
        .post_json(MERGE, &body)
        .await
        .assert_status(StatusCode::OK);

    let viewer = create_user_client(&server, "merge-viewer@test.com", "viewer").await;
    viewer
        .post_json(MERGE, &body)
        .await
        .assert_status(StatusCode::FORBIDDEN);

    TestClient::new(&server.api_url)
        .post_json(MERGE, &body)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

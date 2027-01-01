//! `POST /api/v1/admin/discover/add`: a title joins the library so something can be done with it,
//! and nothing is wanted by that.

use crate::common::*;
use crate::want_discover_season_test::{configure_tmdb, season_payload};
use reqwest::StatusCode;
use serde_json::{Value, json};
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const PATH: &str = "/api/v1/admin/discover/add";

fn show(seasons: &[u32]) -> Value {
    json!({
        "media_type": "tv",
        "provider": "tmdb",
        "provider_id": "9001",
        "title": "Added Show",
        "identifiers": { "tmdb_id": "9001" },
        "seasons": seasons,
    })
}

async fn server_with_seasons() -> (TestServer, MockServer) {
    let server = TestServer::start_api_only().await;
    let mock = MockServer::start().await;
    configure_tmdb(&server, &mock).await;
    for (season, episodes) in [(1, 2), (2, 3)] {
        Mock::given(method("GET"))
            .and(path(format!("/tv/9001/season/{season}")))
            .respond_with(ResponseTemplate::new(200).set_body_json(season_payload(episodes)))
            .mount(&mock)
            .await;
    }
    (server, mock)
}

async fn add(client: &TestClient, body: &Value) -> Value {
    let resp = client.post_json(PATH, body).await;
    resp.assert_ok();
    resp.json()
}

#[tokio::test]
async fn a_show_is_added_with_the_episodes_asked_for_and_wants_none_of_them() {
    let (server, _mock) = server_with_seasons().await;

    let added = add(&server.admin_client(), &show(&[2, 1])).await;

    assert_eq!(added["media_type"], "show");
    let listed: Vec<(u64, usize)> = added["seasons"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            (
                s["season_number"].as_u64().unwrap(),
                s["episodes"].as_array().unwrap().len(),
            )
        })
        .collect();
    assert_eq!(listed, [(2, 3), (1, 2)]);

    let (episodes, wanted): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), COUNT(*) FILTER (WHERE te.want_status <> 'none')
         FROM tv_episodes te JOIN tv_seasons ts ON ts.id = te.season_id
         WHERE ts.show_id = $1::uuid",
    )
    .bind(added["media_id"].as_str().unwrap())
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert_eq!((episodes, wanted), (5, 0));
}

#[tokio::test]
async fn adding_twice_answers_with_the_same_rows() {
    let (server, _mock) = server_with_seasons().await;
    let client = server.admin_client();

    let first = add(&client, &show(&[1])).await;
    let second = add(&client, &show(&[1])).await;

    assert_eq!(first, second);
}

#[tokio::test]
async fn what_was_added_can_be_marked_watched_at_once() {
    let (server, _mock) = server_with_seasons().await;
    let client = server.admin_client();
    let added = add(&client, &show(&[1, 2])).await;

    let resp = client
        .put_json(
            &format!(
                "/api/v1/admin/tv/shows/{}/watch-state",
                added["media_id"].as_str().unwrap()
            ),
            &json!({ "watched": true }),
        )
        .await;

    resp.assert_ok();
    assert_eq!(resp.json::<Value>()["updated_count"], 5);
}

#[tokio::test]
async fn a_movie_is_added_without_being_wanted() {
    let server = TestServer::start_api_only().await;
    let added = add(
        &server.admin_client(),
        &json!({
            "media_type": "movie",
            "provider": "tmdb",
            "provider_id": "7202",
            "title": "Added Movie",
            "identifiers": { "tmdb_id": "7202" },
        }),
    )
    .await;

    assert_eq!(added["media_type"], "movie");
    assert_eq!(added["seasons"], json!([]));
    let status: String = sqlx::query_scalar("SELECT want_status FROM movies WHERE id = $1::uuid")
        .bind(added["media_id"].as_str().unwrap())
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(status, "none");
}

#[tokio::test]
async fn a_season_the_provider_cannot_give_is_an_error() {
    let (server, _mock) = server_with_seasons().await;
    let resp = server.admin_client().post_json(PATH, &show(&[1, 7])).await;
    resp.assert_status(StatusCode::BAD_GATEWAY);
}

#[tokio::test]
async fn only_titles_and_only_for_contributors() {
    let server = TestServer::start_api_only().await;
    let mut book = show(&[]);
    book["media_type"] = json!("book");
    let resp = server.admin_client().post_json(PATH, &book).await;
    resp.assert_status(StatusCode::BAD_REQUEST);

    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    let resp = viewer.post_json(PATH, &show(&[])).await;
    resp.assert_status(StatusCode::FORBIDDEN);
}

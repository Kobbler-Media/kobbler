//! `POST /api/v1/admin/discover/add`: a title joins the library so something can be done with it,
//! and nothing is wanted by that.

use crate::common::*;
use crate::want_discover_season_test::{configure_tmdb, season_payload};
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;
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
    let mut person = show(&[]);
    person["media_type"] = json!("person");
    let resp = server.admin_client().post_json(PATH, &person).await;
    resp.assert_status(StatusCode::BAD_REQUEST);

    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    for body in [show(&[]), book()] {
        let resp = viewer.post_json(PATH, &body).await;
        resp.assert_status(StatusCode::FORBIDDEN);
    }
}

fn book() -> Value {
    json!({
        "media_type": "book",
        "provider": "hardcover",
        "provider_id": "427",
        "title": "The Final Empire",
        "authors": ["Brandon Sanderson"],
        "description": "Ash falls from the sky.",
        "publisher": "Tor",
        "page_count": 541,
        "genres": ["Fantasy"],
        "rating": 4.4,
        "identifiers": { "hardcover": "427", "isbn13": "9780765311788" },
    })
}

async fn added_book(client: &TestClient) -> Uuid {
    let added = add(client, &book()).await;
    assert_eq!(added["media_type"], "book");
    assert_eq!(added["seasons"], json!([]));
    added["media_id"].as_str().unwrap().parse().unwrap()
}

#[tokio::test]
async fn a_book_is_added_with_what_discover_knows_and_nothing_is_searched_for() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let id = added_book(&client).await;

    let found: Value = client
        .get(&format!("/api/v1/library/books/{id}"))
        .await
        .json();
    for (field, value) in [
        ("title", json!("The Final Empire")),
        ("publisher", json!("Tor")),
        ("page_count", json!(541)),
        ("genres", json!(["Fantasy"])),
        ("want_status", json!("none")),
        ("is_in_library", json!(false)),
    ] {
        assert_eq!(found[field], value, "{field}");
    }
    assert_eq!(found["authors"][0]["name"], "Brandon Sanderson");
    assert_eq!(found["identifiers"]["hardcover"], "427");

    let searches: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM job_status WHERE job_type = 'book_want'")
            .fetch_one(&server.pool)
            .await
            .unwrap();
    assert_eq!(searches, 0);
}

#[tokio::test]
async fn a_book_that_is_there_already_is_left_as_it_is() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let id = added_book(&client).await;
    assert_eq!(added_book(&client).await, id);

    client
        .post_json(&format!("/api/v1/library/books/{id}/want"), &json!({}))
        .await
        .assert_success();
    assert_eq!(added_book(&client).await, id);

    let rows: Vec<String> = sqlx::query_scalar("SELECT want_status FROM books")
        .fetch_all(&server.pool)
        .await
        .unwrap();
    assert_eq!(rows, ["wanted"]);
}

#[tokio::test]
async fn a_book_is_found_again_when_its_identifiers_leave_the_provider_out() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let mut bare = book();
    bare["identifiers"] = json!({ "isbn13": "9780765311788" });

    let first = add(&client, &bare).await;

    assert_eq!(add(&client, &bare).await, first);
}

async fn shelve(client: &TestClient, book: Uuid) -> String {
    let shelf: Value = client
        .post_json("/api/v1/library/shelves", &json!({ "name": "Holiday" }))
        .await
        .json();
    let shelf = shelf.as_str().or(shelf["id"].as_str()).unwrap().to_string();
    client
        .post_json(
            &format!("/api/v1/library/shelves/{shelf}/items"),
            &json!({ "book_ids": [book] }),
        )
        .await
        .assert_success();
    shelf
}

#[tokio::test]
async fn an_added_book_stays_off_the_library_lists_and_devices_but_is_on_its_shelf() {
    let server = TestServer::start().await;
    let client = server.admin_client();
    let (_, device) = create_device(&server, get_admin_user_id(&server).await).await;
    let id = added_book(&client).await;
    let shelf = shelve(&client, id).await;
    client
        .put_json(
            &format!("/api/v1/admin/books/{id}/reading"),
            &json!({ "status": "finished", "rating": 4 }),
        )
        .await
        .assert_success();

    for query in [
        "in_library=true",
        "want_status=library_visible",
        "want_status=active",
    ] {
        let listed: Value = client
            .get(&format!("/api/v1/library/books?{query}"))
            .await
            .json();
        assert_eq!(listed["items"], json!([]), "{query}");
        assert_eq!(listed["total_count"], 0, "{query}");
    }

    let authors: Value = client.get("/api/v1/library/authors").await.json();
    assert_eq!(authors["items"], json!([]));
    let stats: Value = client.get("/api/v1/library/stats").await.json();
    assert_eq!(stats["books_count"], 0);
    assert_eq!(stats["authors_count"], 0);

    let on_shelf: Value = client
        .get(&format!("/api/v1/library/shelves/{shelf}/items"))
        .await
        .json();
    assert_eq!(on_shelf.as_array().unwrap().len(), 1);
    assert_eq!(on_shelf[0]["is_in_library"], false);
    assert_eq!(on_shelf[0]["want_status"], "none");
    let shelves: Value = client.get("/api/v1/library/shelves").await.json();
    assert_eq!(shelves["items"][0]["book_count"], 1);

    let sync = server.kobo_client().kobo_sync(&device).await;
    sync.assert_ok();
    let sent: Value = sync.json();
    assert!(
        sent.as_array()
            .unwrap()
            .iter()
            .all(|e| e.get("NewEntitlement").is_none() && e.get("ChangedEntitlement").is_none()),
        "{sent}"
    );
}

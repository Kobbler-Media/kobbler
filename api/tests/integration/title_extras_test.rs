//! What a title page adds from TMDB and OMDb, and the page of a person the library doesn't have.

use crate::common::*;
use crate::kids_mode_test::kids_client;
use reqwest::StatusCode;
use serde_json::{Value, json};
use wiremock::matchers::{method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const MOVIE: &str = "/api/v1/admin/discover/movie/tmdb/603/extras";
const SHOW: &str = "/api/v1/admin/discover/tv/tmdb/1396/extras";
const PERSON: &str = "/api/v1/admin/discover/person/tmdb/6384";

async fn use_provider(server: &TestServer, provider: &str, base_url: &str) {
    sqlx::query(
        "INSERT INTO video_metadata_providers (id, provider_type, config, enabled)
         VALUES (gen_random_uuid(), $1, jsonb_build_object('api_key', 'k', 'base_url', $2::text), true)
         ON CONFLICT (provider_type) DO UPDATE SET config = EXCLUDED.config, enabled = true",
    )
    .bind(provider)
    .bind(base_url)
    .execute(&server.pool)
    .await
    .unwrap();
}

async fn answer(mock: &MockServer, at: &str, body: Value) {
    Mock::given(method("GET"))
        .and(path(at))
        .respond_with(ResponseTemplate::new(200).set_body_json(body))
        .mount(mock)
        .await;
}

fn film(id: i64, title: &str, date: &str) -> Value {
    json!({ "id": id, "title": title, "release_date": date, "poster_path": "/p.jpg" })
}

async fn matrix(tmdb: &MockServer) {
    answer(
        tmdb,
        "/movie/603",
        json!({
            "id": 603,
            "external_ids": { "imdb_id": "tt0133093" },
            "belongs_to_collection": { "id": 2344, "name": "The Matrix Collection" },
            "recommendations": { "results": [film(1, "Dark City", "1998-02-27")] },
            "similar": { "results": [film(1, "Dark City", "1998-02-27"), film(2, "Tron", "1982-07-09")] },
            "videos": { "results": [
                { "site": "YouTube", "type": "Featurette", "key": "feat", "name": "Making of", "official": true },
                { "site": "YouTube", "type": "Trailer", "key": "fan", "name": "Fan cut", "official": false },
                { "site": "Vimeo", "type": "Trailer", "key": "vim", "name": "Vimeo", "official": true },
                { "site": "YouTube", "type": "Trailer", "key": "real", "name": "Official Trailer", "official": true }
            ] }
        }),
    )
    .await;
    answer(
        tmdb,
        "/collection/2344",
        json!({ "id": 2344, "name": "The Matrix Collection", "parts": [
            film(604, "Reloaded", "2003-05-15"), film(999, "Untitled", ""), film(603, "The Matrix", "1999-03-31")
        ] }),
    )
    .await;
}

fn titles(items: &Value) -> Vec<&str> {
    items
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["title"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn a_film_brings_related_titles_its_series_a_trailer_and_scores() {
    let server = TestServer::start_api_only().await;
    let (tmdb, omdb) = (MockServer::start().await, MockServer::start().await);
    use_provider(&server, "tmdb", &tmdb.uri()).await;
    use_provider(&server, "omdb", &omdb.uri()).await;
    matrix(&tmdb).await;
    Mock::given(query_param("i", "tt0133093"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "Response": "True", "imdbRating": "8.7", "imdbVotes": "2,100,000",
            "Ratings": [
                { "Source": "Internet Movie Database", "Value": "8.7/10" },
                { "Source": "Rotten Tomatoes", "Value": "83%" }
            ]
        })))
        .mount(&omdb)
        .await;
    sqlx::query(
        "INSERT INTO movies (id, title, identifiers) VALUES (gen_random_uuid(), 'Reloaded', '{\"tmdb_id\":\"604\"}')",
    )
    .execute(&server.pool)
    .await
    .unwrap();

    let client = server.admin_client();
    let resp = client.get(MOVIE).await;
    resp.assert_ok();
    let body: Value = resp.json();

    assert_eq!(
        titles(&body["related"]),
        ["Dark City", "Tron"],
        "each once, recommended first"
    );
    assert_eq!(body["collection"]["name"], "The Matrix Collection");
    assert_eq!(
        titles(&body["collection"]["items"]),
        ["The Matrix", "Reloaded", "Untitled"],
        "in the order they came out, undated last"
    );
    assert!(body["collection"]["items"][1]["library_id"].is_string());
    assert_eq!(
        body["trailer"],
        json!({ "youtube_id": "real", "name": "Official Trailer" })
    );
    assert_eq!(
        body["scores"],
        json!({ "imdb": 8.7, "imdb_votes": 2100000, "rotten_tomatoes": 83 })
    );

    client.get(MOVIE).await.assert_ok();
    assert_eq!(
        tmdb.received_requests().await.unwrap().len(),
        2,
        "the second is from the cache"
    );
    assert_eq!(omdb.received_requests().await.unwrap().len(), 1);
}

#[tokio::test]
async fn a_show_without_omdb_has_no_scores_and_a_teaser_will_do() {
    let server = TestServer::start_api_only().await;
    let tmdb = MockServer::start().await;
    use_provider(&server, "tmdb", &tmdb.uri()).await;
    answer(
        &tmdb,
        "/tv/1396",
        json!({
            "id": 1396,
            "external_ids": { "imdb_id": "tt0903747" },
            "recommendations": { "results": [{ "id": 7, "name": "Ozark" }] },
            "similar": { "results": [] },
            "videos": { "results": [{ "site": "YouTube", "type": "Teaser", "key": "t", "name": "Teaser" }] }
        }),
    )
    .await;
    let body: Value = server.admin_client().get(SHOW).await.json();
    assert_eq!(titles(&body["related"]), ["Ozark"]);
    assert_eq!(body["related"][0]["media_type"], "tv");
    assert_eq!(body["trailer"]["youtube_id"], "t");
    assert_eq!(
        (&body["collection"], &body["scores"]),
        (&Value::Null, &Value::Null)
    );
}

#[tokio::test]
async fn a_scores_failure_leaves_the_rest() {
    let server = TestServer::start_api_only().await;
    let (tmdb, omdb) = (MockServer::start().await, MockServer::start().await);
    use_provider(&server, "tmdb", &tmdb.uri()).await;
    use_provider(&server, "omdb", &omdb.uri()).await;
    matrix(&tmdb).await;
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&omdb)
        .await;
    let resp = server.admin_client().get(MOVIE).await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["scores"], Value::Null);
    assert_eq!(titles(&body["related"]).len(), 2);
}

#[tokio::test]
async fn a_person_outside_the_library_has_a_page() {
    let server = TestServer::start_api_only().await;
    let tmdb = MockServer::start().await;
    use_provider(&server, "tmdb", &tmdb.uri()).await;
    answer(
        &tmdb,
        "/person/6384",
        json!({ "id": 6384, "name": "Keanu Reeves", "biography": "Actor.", "birthday": "1964-09-02",
                "known_for_department": "Acting", "place_of_birth": "Beirut", "profile_path": "/k.jpg" }),
    )
    .await;
    answer(
        &tmdb,
        "/person/6384/combined_credits",
        json!({ "cast": [{ "id": 603, "media_type": "movie", "title": "The Matrix", "character": "Neo",
                           "release_date": "1999-03-31" }], "crew": [] }),
    )
    .await;
    let client = server.admin_client();

    let body: Value = client.get(PERSON).await.json();
    assert_eq!(body["name"], "Keanu Reeves");
    assert_eq!(body["library_id"], Value::Null);
    assert_eq!(body["place_of_birth"], "Beirut");
    assert!(
        body["image_url"]
            .as_str()
            .unwrap()
            .starts_with("/api/v1/discover/art?src=")
    );
    assert_eq!(body["credits"][0]["character"], "Neo");
    assert_eq!(body["credits"][0]["in_library"], false);

    sqlx::query(
        "INSERT INTO people (id, name, identifiers) VALUES (gen_random_uuid(), 'Keanu Reeves', '{\"tmdb_id\":\"6384\"}')",
    )
    .execute(&server.pool)
    .await
    .unwrap();
    let body: Value = client.get(PERSON).await.json();
    assert!(body["library_id"].is_string(), "{body}");
}

#[tokio::test]
async fn who_may_ask_and_what_goes_wrong() {
    let server = TestServer::start_api_only().await;
    let tmdb = MockServer::start().await;
    use_provider(&server, "tmdb", &tmdb.uri()).await;
    let kids = kids_client(&server, "kid@test.com").await;
    for path in [MOVIE, SHOW, PERSON] {
        TestClient::new(&server.api_url)
            .get(path)
            .await
            .assert_status(StatusCode::UNAUTHORIZED);
        kids.get(path).await.assert_status(StatusCode::NOT_FOUND);
        server
            .admin_client()
            .get(path)
            .await
            .assert_status(StatusCode::BAD_GATEWAY);
    }
    for bad in ["book/tmdb/1", "movie/tvdb/1", "movie/tmdb/abc"] {
        server
            .admin_client()
            .get(&format!("/api/v1/admin/discover/{bad}/extras"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
}

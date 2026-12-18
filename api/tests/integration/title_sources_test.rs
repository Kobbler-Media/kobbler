use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

// The title editor's "Fill from sources": credits and alternate titles taken from a
// provider's record, replacing what a title has or combined with it.

async fn create(server: &TestServer, path: &str, title: &str) -> String {
    let resp = server
        .admin_client()
        .post_json(path, &json!({ "title": title, "year": 2022 }))
        .await;
    resp.assert_status(StatusCode::CREATED);
    resp.json::<Value>()["id"].as_str().unwrap().to_string()
}

fn credits(mode: &str) -> Value {
    json!({
        "provider": "tmdb",
        "mode": mode,
        "cast": [
            { "name": "Jeremy Allen White", "character": "Carmy", "order": 0, "profile_url": null, "external_id": "9001" },
            { "name": "Ayo Edebiri", "character": "Sydney", "order": 1, "profile_url": null, "external_id": "9002" },
            { "name": "No Id Person", "character": "Extra", "order": 2, "profile_url": null, "external_id": null }
        ],
        "crew": [
            { "name": "Christopher Storer", "department": "Writing", "job": "Creator", "profile_url": null, "external_id": "9003" }
        ]
    })
}

fn names(list: &Value, key: &str) -> Vec<String> {
    list.as_array()
        .unwrap()
        .iter()
        .map(|c| c[key].as_str().unwrap().to_string())
        .collect()
}

#[tokio::test]
async fn importing_credits_replaces_cast_and_crew() {
    let server = TestServer::start_api_only().await;
    for (create_path, base) in [
        ("/api/v1/admin/movies", "/api/v1/admin/movies"),
        ("/api/v1/admin/tv/shows", "/api/v1/admin/tv/shows"),
    ] {
        let id = create(&server, create_path, "The Bear").await;
        let resp = server
            .admin_client()
            .post_json(&format!("{base}/{id}/credits/import"), &credits("replace"))
            .await;
        resp.assert_ok();
        // People without a provider id can't be matched again later, so they are skipped.
        assert_eq!(resp.json::<Value>(), json!({ "cast": 2, "crew": 1 }));

        let title: Value = server
            .admin_client()
            .get(&format!("{base}/{id}"))
            .await
            .json();
        assert_eq!(
            names(&title["cast"], "person_name"),
            ["Jeremy Allen White", "Ayo Edebiri"]
        );
        assert_eq!(names(&title["cast"], "character_name"), ["Carmy", "Sydney"]);
        assert_eq!(names(&title["crew"], "job"), ["Creator"]);
    }
}

#[tokio::test]
async fn combining_credits_keeps_the_people_already_there() {
    let server = TestServer::start_api_only().await;
    let id = create(&server, "/api/v1/admin/movies", "The Bear").await;
    let by_hand = server
        .admin_client()
        .post_json("/api/v1/admin/people", &json!({ "name": "Added By Hand" }))
        .await
        .json::<Value>()["id"]
        .clone();
    server
        .admin_client()
        .put_json(
            &format!("/api/v1/admin/movies/{id}/cast"),
            &json!([{ "person_id": by_hand, "character_name": "Cousin", "cast_order": 0 }]),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let first = server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/movies/{id}/credits/import"),
            &credits("combine"),
        )
        .await;
    first.assert_ok();
    assert_eq!(first.json::<Value>(), json!({ "cast": 3, "crew": 1 }));

    // Combining the same source again adds nobody twice.
    let again = server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/movies/{id}/credits/import"),
            &credits("combine"),
        )
        .await;
    assert_eq!(again.json::<Value>(), json!({ "cast": 3, "crew": 1 }));

    let movie: Value = server
        .admin_client()
        .get(&format!("/api/v1/admin/movies/{id}"))
        .await
        .json();
    assert_eq!(
        names(&movie["cast"], "person_name"),
        ["Added By Hand", "Jeremy Allen White", "Ayo Edebiri"]
    );
}

#[tokio::test]
async fn importing_credits_rejects_bad_requests() {
    let server = TestServer::start_api_only().await;
    let id = create(&server, "/api/v1/admin/movies", "The Bear").await;
    let admin = server.admin_client();

    admin
        .post_json(
            &format!(
                "/api/v1/admin/movies/{}/credits/import",
                uuid::Uuid::new_v4()
            ),
            &credits("replace"),
        )
        .await
        .assert_status(StatusCode::NOT_FOUND);
    admin
        .post_json(
            &format!(
                "/api/v1/admin/tv/shows/{}/credits/import",
                uuid::Uuid::new_v4()
            ),
            &credits("replace"),
        )
        .await
        .assert_status(StatusCode::NOT_FOUND);
    let mut no_provider = credits("replace");
    no_provider["provider"] = json!(" ");
    admin
        .post_json(
            &format!("/api/v1/admin/movies/{id}/credits/import"),
            &no_provider,
        )
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    admin
        .post_json(
            &format!("/api/v1/admin/movies/{id}/credits/import"),
            &credits("shuffle"),
        )
        .await
        .assert_status(StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn importing_credits_needs_an_editor() {
    let server = TestServer::start_api_only().await;
    let id = create(&server, "/api/v1/admin/movies", "The Bear").await;
    let path = format!("/api/v1/admin/movies/{id}/credits/import");

    TestClient::new(&server.api_url)
        .post_json(&path, &credits("replace"))
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    viewer
        .post_json(&path, &credits("replace"))
        .await
        .assert_status(StatusCode::FORBIDDEN);
    let contributor = create_user_client(&server, "contrib@test.com", "contributor").await;
    contributor
        .post_json(&path, &credits("replace"))
        .await
        .assert_ok();
}

#[tokio::test]
async fn alternate_titles_can_be_edited() {
    let server = TestServer::start_api_only().await;
    for base in ["/api/v1/admin/movies", "/api/v1/admin/tv/shows"] {
        let id = create(&server, base, "The Bear").await;
        let title: Value = server
            .admin_client()
            .get(&format!("{base}/{id}"))
            .await
            .json();
        assert_eq!(title["alternate_titles"], json!([]));

        server
            .admin_client()
            .patch_json(
                &format!("{base}/{id}"),
                &json!({ "alternate_titles": ["L'Ours", "Der Bär"] }),
            )
            .await
            .assert_success();
        let title: Value = server
            .admin_client()
            .get(&format!("{base}/{id}"))
            .await
            .json();
        assert_eq!(title["alternate_titles"], json!(["L'Ours", "Der Bär"]));
    }
}

#[tokio::test]
async fn provider_details_carry_their_alternate_titles() {
    let server = TestServer::start_api_only().await;
    let tmdb = MockServer::start().await;
    sqlx::query(
        "UPDATE video_metadata_providers
         SET config = jsonb_build_object('api_key', 'test-tmdb-key', 'base_url', $1), enabled = true
         WHERE provider_type = 'tmdb'",
    )
    .bind(tmdb.uri())
    .execute(&server.pool)
    .await
    .unwrap();
    let routes = [
        (
            "/movie/1091",
            json!({ "id": 1091, "title": "The Thing", "release_date": "1982-06-25", "genres": [] }),
        ),
        (
            "/movie/1091/alternative_titles",
            json!({ "id": 1091, "titles": [{ "iso_3166_1": "US", "title": "La Cosa" }] }),
        ),
        (
            "/tv/2316",
            json!({ "id": 2316, "name": "The Office", "first_air_date": "2005-03-24", "genres": [] }),
        ),
        (
            "/tv/2316/alternative_titles",
            json!({ "id": 2316, "results": [{ "iso_3166_1": "US", "title": "Office (US)" }] }),
        ),
    ];
    for (route, body) in routes {
        Mock::given(method("GET"))
            .and(path(route))
            .respond_with(ResponseTemplate::new(200).set_body_json(body))
            .mount(&tmdb)
            .await;
    }

    let movie: Value = server
        .admin_client()
        .get("/api/v1/admin/video-metadata/movies/1091?provider=tmdb")
        .await
        .json();
    assert_eq!(movie["title"], "The Thing");
    assert_eq!(movie["alternate_titles"], json!(["La Cosa"]));
    let show: Value = server
        .admin_client()
        .get("/api/v1/admin/video-metadata/tv/2316?provider=tmdb")
        .await
        .json();
    assert_eq!(show["alternate_titles"], json!(["Office (US)"]));
}

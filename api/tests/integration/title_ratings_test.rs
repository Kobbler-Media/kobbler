//! A user's own rating of a film or episode, and what the provider's viewers think.

use crate::common::*;
use kobbler_db::repositories::metadata_cache;
use kobbler_metadata::metadata::MetadataResult;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

#[tokio::test]
async fn a_rating_is_set_and_cleared_without_touching_the_rest() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let movie: Value = client
        .post_json("/api/v1/admin/movies", &json!({"title": "Heat"}))
        .await
        .json();
    let (_, _, episode) = create_show_season_episode(&server, "Severance").await;

    for (table, state) in [
        (
            "movie_watch_states",
            format!(
                "/api/v1/admin/movies/{}/watch-state",
                movie["id"].as_str().unwrap()
            ),
        ),
        (
            "tv_watch_states",
            format!("/api/v1/admin/tv/episodes/{episode}/watch-state"),
        ),
    ] {
        let steps = [
            (json!({"rating": 4.0}), false, json!(4.0), json!(null)),
            (
                json!({"watched": true, "position_seconds": 90}),
                true,
                json!(4.0),
                json!(90),
            ),
            (json!({"rating": null}), true, json!(null), json!(90)),
            (json!({"rating": 2.5}), true, json!(2.5), json!(90)),
            (json!({"watched": false}), false, json!(2.5), json!(90)),
            (json!({}), false, json!(2.5), json!(90)),
        ];
        for (body, watched, rating, position) in steps {
            client.put_json(&state, &body).await.assert_ok();
            let now: Value = client.get(&state).await.json();
            assert_eq!(now["watched"], watched, "{state} {body}");
            assert_eq!(now["rating"], rating, "{state} {body}");
            assert_eq!(now["position_seconds"], position, "{state} {body}");
        }

        let source = || async {
            sqlx::query_scalar::<_, String>(sqlx::AssertSqlSafe(format!(
                "SELECT source FROM {table}"
            )))
            .fetch_one(&server.pool)
            .await
            .unwrap()
        };
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE {table} SET source = 'stremio'"
        )))
        .execute(&server.pool)
        .await
        .unwrap();
        client
            .put_json(&state, &json!({"rating": 5.0}))
            .await
            .assert_ok();
        assert_eq!(source().await, "stremio", "rating an import is not a play");
        client
            .put_json(&state, &json!({"watched": true}))
            .await
            .assert_ok();
        assert_eq!(source().await, "local");
    }
}

#[tokio::test]
async fn enrichment_brings_the_viewers_rating_of_each_episode() {
    let server = TestServer::start_api_only().await;
    let mock = MockServer::start().await;
    sqlx::query(
        "UPDATE video_metadata_providers SET enabled = provider_type = 'tmdb',
         config = jsonb_build_object('api_key', 'k', 'base_url', $1::text)",
    )
    .bind(mock.uri())
    .execute(&server.pool)
    .await
    .unwrap();
    let episode = |n: i32, rating: f64, votes: i32| json!({"id": n, "episode_number": n, "name": format!("Part {n}"), "vote_average": rating, "vote_count": votes});
    for (at, body) in [
        (
            "/tv/95396",
            json!({"id": 95396, "name": "Severance", "genres": [], "seasons": [{"season_number": 1, "episode_count": 2}]}),
        ),
        (
            "/tv/95396/season/1",
            json!({"season_number": 1, "episodes": [episode(1, 8.4, 1200), episode(2, 0.0, 0)]}),
        ),
    ] {
        Mock::given(method("GET"))
            .and(path(at))
            .respond_with(ResponseTemplate::new(200).set_body_json(body))
            .mount(&mock)
            .await;
    }
    let client = server.admin_client();
    let show: Value = client
        .post_json(
            "/api/v1/admin/tv/shows",
            &json!({"title": "Severance", "identifiers": {"tmdb_id": "95396"}}),
        )
        .await
        .json();
    let show: Uuid = show["id"].as_str().unwrap().parse().unwrap();
    kobbler_metadata::enrich::tv_show::enrich_tv_show(&server.pool, show, false)
        .await
        .unwrap();

    let ids: Vec<Uuid> =
        sqlx::query_scalar("SELECT id FROM tv_episodes ORDER BY episode_sort_order")
            .fetch_all(&server.pool)
            .await
            .unwrap();
    let expected = [(json!(8.4), json!(1200)), (json!(null), json!(null))];
    for (id, (rating, count)) in ids.iter().zip(expected) {
        let got: Value = client
            .get(&format!("/api/v1/admin/tv/episodes/{id}"))
            .await
            .json();
        assert_eq!(got["rating"], rating, "{got}");
        assert_eq!(got["rating_count"], count, "{got}");
        assert!(
            got["title"].is_string(),
            "the episode itself is still there"
        );
    }
}

#[tokio::test]
async fn book_search_says_what_the_library_holds() {
    let server = TestServer::start_api_only().await;
    sqlx::query("UPDATE metadata_providers SET enabled = provider_type = 'hardcover'")
        .execute(&server.pool)
        .await
        .unwrap();
    let results: Vec<MetadataResult> = ["held", "wanted", "unknown"]
        .into_iter()
        .map(|id| MetadataResult {
            external_id: Some(id.into()),
            ..MetadataResult::new("hardcover", format!("Dune {id}"))
        })
        .collect();
    metadata_cache::set(
        &server.pool,
        "hardcover",
        "title:dune",
        &serde_json::to_value(results).unwrap(),
        time::OffsetDateTime::now_utc() + time::Duration::days(1),
    )
    .await
    .unwrap();
    let mut ids = Vec::new();
    for (external, want) in [("held", "none"), ("wanted", "wanted")] {
        let id = create_book(&server, external).await;
        sqlx::query("UPDATE books SET want_status = $2, identifiers = jsonb_build_object('hardcover', $3::text) WHERE id = $1")
            .bind(id)
            .bind(want)
            .bind(external)
            .execute(&server.pool)
            .await
            .unwrap();
        ids.push(id);
    }
    create_stub_book_file(&server.pool, ids[0]).await;

    let body: Value = server
        .admin_client()
        .get("/api/v1/admin/metadata/search?title=Dune")
        .await
        .json();

    let find = |id: &str| {
        body["results"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["external_id"] == id)
            .unwrap_or_else(|| panic!("{id} missing: {body}"))
    };
    assert_eq!(find("held")["library_id"], ids[0].to_string());
    assert_eq!(find("held")["is_in_library"], true);
    assert_eq!(find("wanted")["library_id"], ids[1].to_string());
    assert_eq!(find("wanted")["is_in_library"], false);
    assert_eq!(find("wanted")["want_status"], "wanted");
    assert!(find("unknown").get("library_id").is_none());
}

#[tokio::test]
async fn list_rows_carry_the_rating_and_the_episodes_being_chased() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    client
        .post_json("/api/v1/admin/movies", &json!({"title": "Heat"}))
        .await
        .assert_success();
    let (show, season, episode) = create_show_season_episode(&server, "Severance").await;
    sqlx::raw_sql("UPDATE movies SET rating = 8.2; UPDATE tv_shows SET rating = 8.7")
        .execute(&server.pool)
        .await
        .unwrap();
    let rows = async |list: &str| -> Value {
        let body: Value = client.get(list).await.json();
        body["items"][0].clone()
    };

    assert_eq!(rows("/api/v1/admin/movies").await["rating"], 8.2);
    for (want_status, special, wanted) in [
        ("none", false, 0),
        ("wanted", false, 1),
        ("downloading", false, 1),
        ("wanted", true, 1),
    ] {
        sqlx::query("UPDATE tv_episodes SET want_status = $1 WHERE id = $2")
            .bind(want_status)
            .bind(episode)
            .execute(&server.pool)
            .await
            .unwrap();
        sqlx::query("UPDATE tv_seasons SET is_special = $1 WHERE id = $2")
            .bind(special)
            .bind(season)
            .execute(&server.pool)
            .await
            .unwrap();
        for list in [
            "/api/v1/admin/tv/shows".to_string(),
            format!("/api/v1/admin/tv/shows?around={show}"),
        ] {
            let row = rows(&list).await;
            assert_eq!(row["rating"], 8.7, "{list}");
            assert_eq!(
                row["wanted_count"], wanted,
                "{list} {want_status} {special}"
            );
        }
    }
}

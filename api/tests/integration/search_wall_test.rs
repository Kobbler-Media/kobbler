use crate::common::*;
use crate::kids_mode_test::{kids_client, seed_movie};
use crate::search_test::{create_test_tv_show, letters_only_token, test_meili};
use kobbler_search::search::{index_movie, index_tv_show_children};
use reqwest::StatusCode;
use serde_json::Value;
use uuid::Uuid;

const WALL: &str = "/api/v1/admin/search/wall";

/// `(from, title, library id)`, in order.
fn entries(resp: &TestResponse) -> Vec<(String, String, Option<String>)> {
    resp.assert_ok();
    resp.json::<Value>()["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| {
            let from = entry["from"].as_str().unwrap();
            let (body, id) = match from {
                "library" => (&entry["hit"], "id"),
                _ => (&entry["item"], "library_id"),
            };
            (
                from.to_string(),
                body["title"].as_str().unwrap().to_string(),
                body[id].as_str().map(str::to_string),
            )
        })
        .collect()
}

struct Rig {
    server: TestServer,
    token: String,
    owned: Uuid,
}

/// A film in the library and the index, TMDB titles among which is that film, and two books.
async fn rig() -> Rig {
    let meili = test_meili().await;
    let server = TestServer::start_api_only_with_search(meili.clone()).await;
    let token = letters_only_token();
    let owned = seed_movie(&server, &token, Some("PG"), &[], None).await;
    sqlx::query("UPDATE movies SET identifiers = '{\"tmdb_id\":\"1\"}' WHERE id = $1")
        .bind(owned)
        .execute(&server.pool)
        .await
        .unwrap();
    index_movie(meili.as_ref(), &server.pool, owned)
        .await
        .unwrap();
    for (media, id, title, popularity, poster, year) in [
        ("movie", 1, token.clone(), 9.0, Some("/own.jpg"), Some(2021)),
        (
            "movie",
            2,
            format!("{token} Two"),
            5.0,
            Some("/two.jpg"),
            Some(2024),
        ),
        ("tv", 3, format!("The {token}"), 2.0, None, None),
    ] {
        sqlx::query(
            "INSERT INTO tmdb_titles (media_type, tmdb_id, original_title, popularity, poster_path, year)
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(media)
        .bind(id)
        .bind(title)
        .bind(popularity)
        .bind(poster)
        .bind(year)
        .execute(&server.pool)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO hardcover_titles (hardcover_id, title, author, users_count, cover_url, year)
         VALUES (7, 'Unrelated', $1, 50, 'https://img.example/7.jpg', 1990)",
    )
    .bind(format!("Ann {token}"))
    .execute(&server.pool)
    .await
    .unwrap();

    let client = server.admin_client();
    for _ in 0..150 {
        if entries(&client.get(&format!("{WALL}?q={token}")).await)
            .iter()
            .any(|(from, _, _)| from == "library")
        {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    Rig {
        server,
        token,
        owned,
    }
}

#[tokio::test]
async fn the_wall_ranks_the_library_with_known_titles_and_lists_each_once() {
    let Rig {
        server,
        token,
        owned,
    } = rig().await;
    let client = server.admin_client();

    let all = client.get(&format!("{WALL}?q={token}")).await;
    assert_eq!(
        entries(&all),
        vec![
            ("library".into(), token.clone(), Some(owned.to_string())),
            ("catalogue".into(), format!("The {token}"), None),
            ("catalogue".into(), format!("{token} Two"), None),
            ("catalogue".into(), "Unrelated".into(), None),
        ],
    );
    let items = all.json::<Value>()["items"].clone();
    assert_eq!(items[2]["item"]["year"], 2024);
    assert!(
        items[2]["item"]["poster_url"]
            .as_str()
            .unwrap()
            .contains("two.jpg")
    );
    assert_eq!(items[3]["item"]["media_type"], "book");
    assert_eq!(items[3]["item"]["poster_url"], "https://img.example/7.jpg");

    assert_eq!(
        entries(&client.get(&format!("{WALL}?q={token}&types=tv_show")).await),
        vec![("catalogue".into(), format!("The {token}"), None)],
    );
    assert!(
        entries(
            &client
                .get(&format!("{WALL}?q={token}&year_from=2022"))
                .await
        )
        .is_empty(),
        "a narrowed wall keeps to the library, whose score and genres are known",
    );
}

#[tokio::test]
async fn seasons_and_episodes_come_after_every_title() {
    let Rig { server, token, .. } = rig().await;
    let show = create_test_tv_show(&server, "Somewhere Else").await;
    let season = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
         VALUES ($1, $2, '1', 1, false)",
    )
    .bind(season)
    .bind(show)
    .execute(&server.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO tv_episodes (season_id, episode_identifier, episode_sort_order, title)
         VALUES ($1, '1', 1, $2)",
    )
    .bind(season)
    .bind(&token)
    .execute(&server.pool)
    .await
    .unwrap();
    index_tv_show_children(test_meili().await.as_ref(), &server.pool, show)
        .await
        .unwrap();

    let client = server.admin_client();
    let mut kinds = Vec::new();
    for _ in 0..150 {
        let wall = client.get(&format!("{WALL}?q={token}")).await;
        kinds = wall.json::<Value>()["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|entry| entry["hit"]["type"].as_str().unwrap_or("known").to_string())
            .collect();
        if kinds.iter().any(|kind| kind == "tv_episode") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    assert_eq!(kinds, ["movie", "known", "known", "known", "tv_episode"]);
}

#[tokio::test]
async fn a_held_title_the_library_search_missed_links_to_its_page() {
    let server = TestServer::start_api_only().await;
    let held = seed_movie(&server, "Parasite", Some("R"), &[], None).await;
    sqlx::query("UPDATE movies SET identifiers = '{\"tmdb_id\":\"6\"}' WHERE id = $1")
        .bind(held)
        .execute(&server.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO tmdb_titles (media_type, tmdb_id, original_title, title, popularity)
         VALUES ('movie', 6, 'Gisaengchung', 'Parasite', 60.0)",
    )
    .execute(&server.pool)
    .await
    .unwrap();

    assert_eq!(
        entries(
            &server
                .admin_client()
                .get(&format!("{WALL}?q=gisaeng"))
                .await
        ),
        vec![(
            "catalogue".into(),
            "Parasite".into(),
            Some(held.to_string())
        )],
    );
}

#[tokio::test]
async fn kids_see_only_the_library_on_the_wall() {
    let Rig {
        server,
        token,
        owned,
    } = rig().await;
    let kids = kids_client(&server, "kid@test.com").await;
    assert_eq!(
        entries(&kids.get(&format!("{WALL}?q={token}")).await),
        vec![("library".into(), token, Some(owned.to_string()))],
    );
}

#[tokio::test]
async fn the_wall_needs_a_query_a_known_type_and_a_login() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    for bad in ["?q=", "?q=dune&types=nope", "?q=dune&genre=Nope"] {
        admin
            .get(&format!("{WALL}{bad}"))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    TestClient::new(&server.api_url)
        .get(&format!("{WALL}?q=dune"))
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

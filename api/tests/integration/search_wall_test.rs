use crate::common::*;
use crate::kids_mode_test::{kids_client, seed_movie};
use crate::search_test::{create_test_tv_show, letters_only_token, test_meili};
use kobbler_db::repositories::title_catalogue;
use kobbler_search::search::{
    KnownTitleDocument, MeiliState, index_movie, index_tv_show_children, reindex_known_titles,
};
use reqwest::StatusCode;
use serde_json::Value;
use tokio::sync::{RwLock, RwLockReadGuard};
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

/// Every test shares one Meilisearch, and a rebuild leaves it only the titles of its own.
pub static KNOWN_TITLES: RwLock<()> = RwLock::const_new(());

struct Rig {
    server: TestServer,
    token: String,
    owned: Uuid,
    _not_rebuilt: RwLockReadGuard<'static, ()>,
}

/// Adds this server's known titles to the index, beside those of other tests.
async fn add_known_titles(meili: &MeiliState, server: &TestServer) {
    let titles = title_catalogue::all(&server.pool).await.unwrap();
    let docs: Vec<KnownTitleDocument> = titles.into_iter().map(Into::into).collect();
    let (client, _) = meili.get_client().await;
    client
        .index("known_titles")
        .add_or_update(&docs, Some("id"))
        .await
        .unwrap();
}

async fn add_tmdb_title(
    server: &TestServer,
    (media, id, title): (&str, i32, &str),
    popularity: f32,
    poster: Option<&str>,
    year: Option<i32>,
) {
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

/// Ids are shared by every test's titles too, so each takes its own.
fn first_id() -> i32 {
    (Uuid::new_v4().as_u128() % 2_000_000_000) as i32
}

/// The wall for `query` once `ready`; indexing takes a moment.
async fn wall_when(
    client: &TestClient,
    query: &str,
    ready: impl Fn(&[(String, String, Option<String>)]) -> bool,
) -> TestResponse {
    for _ in 0..150 {
        let wall = client.get(&format!("{WALL}?q={query}")).await;
        if ready(&entries(&wall)) {
            return wall;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    panic!("the wall for {query} never got ready");
}

/// A film in the library and the index, TMDB titles among which is that film, and two books.
async fn rig() -> Rig {
    let not_rebuilt = KNOWN_TITLES.read().await;
    let meili = test_meili().await;
    let server = TestServer::start_api_only_with_search(meili.clone()).await;
    let token = letters_only_token();
    let id = first_id();
    let owned = seed_movie(&server, &token, Some("PG"), &[], None).await;
    sqlx::query(
        "UPDATE movies SET identifiers = jsonb_build_object('tmdb_id', $2::text) WHERE id = $1",
    )
    .bind(owned)
    .bind(id.to_string())
    .execute(&server.pool)
    .await
    .unwrap();
    index_movie(meili.as_ref(), &server.pool, owned)
        .await
        .unwrap();
    let (two, show) = (format!("{token} Two"), format!("The {token}"));
    add_tmdb_title(
        &server,
        ("movie", id, &token),
        9.0,
        Some("/own.jpg"),
        Some(2021),
    )
    .await;
    add_tmdb_title(
        &server,
        ("movie", id + 1, &two),
        5.0,
        Some("/two.jpg"),
        Some(2024),
    )
    .await;
    add_tmdb_title(&server, ("tv", id, &show), 2.0, None, None).await;
    sqlx::query(
        "INSERT INTO hardcover_titles (hardcover_id, title, author, users_count, cover_url, year)
         VALUES ($1, 'Unrelated', $2, 50, 'https://img.example/7.jpg', 1990)",
    )
    .bind(id)
    .bind(format!("Ann {token}"))
    .execute(&server.pool)
    .await
    .unwrap();
    add_known_titles(&meili, &server).await;

    wall_when(&server.admin_client(), &token, |found| {
        found.len() == 4 && found.iter().any(|(from, _, _)| from == "library")
    })
    .await;
    Rig {
        server,
        token,
        owned,
        _not_rebuilt: not_rebuilt,
    }
}

#[tokio::test]
async fn the_wall_ranks_the_library_with_known_titles_and_lists_each_once() {
    let Rig {
        server,
        token,
        owned,
        ..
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
async fn a_misspelled_or_numbered_title_is_found_best_known_first() {
    let _not_rebuilt = KNOWN_TITLES.read().await;
    let meili = test_meili().await;
    let server = TestServer::start_api_only_with_search(meili.clone()).await;
    let token = letters_only_token();
    let id = first_id();
    for (n, title, popularity) in [
        (0, format!("{token} Nights"), 3.0),
        (1, format!("{token}: Part Two"), 90.0),
    ] {
        add_tmdb_title(&server, ("movie", id + n, &title), popularity, None, None).await;
    }
    add_known_titles(&meili, &server).await;
    let client = server.admin_client();
    wall_when(&client, &token, |found| found.len() == 2).await;

    let mut misspelled = token.clone();
    misspelled.remove(10);
    for (query, expected) in [
        (token.clone(), vec!["Part Two", "Nights"]),
        (misspelled, vec!["Part Two", "Nights"]),
        (format!("{token} part 2"), vec!["Part Two"]),
        (format!("{token} nihgts"), vec!["Nights", "Part Two"]),
    ] {
        let found = entries(&client.get(&format!("{WALL}?q={query}")).await);
        let titles: Vec<&str> = found
            .iter()
            .map(|(_, title, _)| title[token.len()..].trim_start_matches([':', ' ']))
            .collect();
        assert_eq!(titles, expected, "{query}");
    }
}

#[tokio::test]
async fn a_rebuild_replaces_the_known_titles() {
    let _alone = KNOWN_TITLES.write().await;
    let meili = test_meili().await;
    let server = TestServer::start_api_only_with_search(meili.clone()).await;
    let client = server.admin_client();
    let (gone, kept) = (letters_only_token(), letters_only_token());
    let id = first_id();
    add_tmdb_title(&server, ("tv", id, &gone), 1.0, None, None).await;
    assert_eq!(
        reindex_known_titles(meili.as_ref(), &server.pool)
            .await
            .unwrap(),
        1
    );
    wall_when(&client, &gone, |found| found.len() == 1).await;

    sqlx::query("UPDATE tmdb_titles SET original_title = $1, tmdb_id = tmdb_id + 1")
        .bind(&kept)
        .execute(&server.pool)
        .await
        .unwrap();
    reindex_known_titles(meili.as_ref(), &server.pool)
        .await
        .unwrap();
    assert!(entries(&client.get(&format!("{WALL}?q={gone}")).await).is_empty());
    assert_eq!(
        entries(&client.get(&format!("{WALL}?q={kept}")).await).len(),
        1
    );
}

#[tokio::test]
async fn kids_see_only_the_library_on_the_wall() {
    let Rig {
        server,
        token,
        owned,
        ..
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

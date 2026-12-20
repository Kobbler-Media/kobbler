use crate::common::*;
use crate::dashboard_test::{create_episode, create_season, create_show};
use crate::kids_mode_test::{kids_client, seed_movie, seed_show};
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

// Browse pages narrowed by genre (or TV's "Continuing") keep their A–Z bar only if the
// bar and its jump target answer for the same narrowed list.

type Title = (
    &'static str,
    Option<&'static str>,
    &'static [&'static str],
    Option<bool>,
);

const CATALOGUE: [Title; 8] = [
    ("Tango", Some("PG-13"), &["Action"], None),
    ("Tiny Toons", Some("TV-Y7"), &["Family"], None),
    ("Toybox", Some("G"), &["Family", "Animation"], None),
    ("Home Movies", None, &["Family"], Some(true)),
    ("Grim Family", Some("R"), &["Family"], None),
    ("9 Lives", Some("PG"), &["Family"], None),
    ("Webslinger", Some("PG-13"), &["Action"], None),
    ("Alpha", Some("G"), &["Drama"], None),
];

const CONTINUING: [&str; 3] = ["Toybox", "Webslinger", "Grim Family"];

async fn seed_movies(server: &TestServer) {
    for (title, rating, genres, kids_override) in CATALOGUE {
        seed_movie(server, title, rating, genres, kids_override).await;
    }
}

async fn seed_shows(server: &TestServer) {
    for (title, rating, genres, kids_override) in CATALOGUE {
        let id: Uuid = seed_show(server, title, rating, genres, kids_override).await;
        let status = if CONTINUING.contains(&title) {
            "continuing"
        } else {
            "ended"
        };
        sqlx::query("UPDATE tv_shows SET status = $2 WHERE id = $1")
            .bind(id)
            .bind(status)
            .execute(&server.pool)
            .await
            .unwrap();
    }
    seed_show(server, "Bundesliga", None, &["Family"], None).await;
    sqlx::query("UPDATE tv_shows SET content_category = 'sport' WHERE title = 'Bundesliga'")
        .execute(&server.pool)
        .await
        .unwrap();
}

async fn assert_letters(client: &TestClient, path: &str, expected: &[&str]) {
    let resp = client.get(path).await;
    resp.assert_ok();
    let letters: Vec<String> = resp.json::<Value>()["letters"]
        .as_array()
        .unwrap()
        .iter()
        .map(|l| l.as_str().unwrap().to_string())
        .collect();
    assert_eq!(letters, expected, "{path}");
}

async fn assert_first(client: &TestClient, path: &str, expected: Option<&str>) {
    let resp = client.get(path).await;
    match expected {
        Some(title) => {
            resp.assert_ok();
            assert_eq!(
                resp.json::<Value>()["title"].as_str(),
                Some(title),
                "{path}"
            );
        }
        None => {
            resp.assert_status(StatusCode::NOT_FOUND);
        }
    }
}

#[tokio::test]
async fn movie_alphabet_bar_honours_genre() {
    let server = TestServer::start_api_only().await;
    seed_movies(&server).await;
    let admin = server.admin_client();
    let kids = kids_client(&server, "kid@test.com").await;
    let letters = "/api/v1/admin/movies/available-letters";
    let first = "/api/v1/admin/movies/first-by-letter";

    for (client, query, expected) in [
        (&admin, "", &["A", "G", "H", "T", "W", "#"][..]),
        (&admin, "?genre=", &["A", "G", "H", "T", "W", "#"]),
        (&admin, "?genre=Family", &["G", "H", "T", "#"]),
        (&admin, "?genre=fAMILY", &["G", "H", "T", "#"]),
        (&admin, "?genre=Western", &[]),
        (&kids, "", &["A", "H", "T", "W", "#"]),
        (&kids, "?genre=Family", &["H", "T", "#"]),
    ] {
        assert_letters(client, &format!("{letters}{query}"), expected).await;
    }

    for (client, query, expected) in [
        (&admin, "letter=T", Some("Tango")),
        (&admin, "letter=T&genre=Family", Some("Tiny Toons")),
        (&admin, "letter=t&genre=family", Some("Tiny Toons")),
        (&admin, "letter=%23&genre=Family", Some("9 Lives")),
        (&admin, "letter=W&genre=Family", None),
        (&admin, "letter=G&genre=Family", Some("Grim Family")),
        (&kids, "letter=G&genre=Family", None),
        (&kids, "letter=T&genre=Family", Some("Tiny Toons")),
    ] {
        assert_first(client, &format!("{first}?{query}"), expected).await;
    }
}

#[tokio::test]
async fn tv_alphabet_bar_honours_genre_and_status() {
    let server = TestServer::start_api_only().await;
    seed_shows(&server).await;
    let admin = server.admin_client();
    let kids = kids_client(&server, "kid@test.com").await;
    let letters = "/api/v1/admin/tv/shows/available-letters";
    let first = "/api/v1/admin/tv/shows/first-by-letter";

    for (client, query, expected) in [
        (&admin, "?genre=Family", &["G", "H", "T", "#"][..]),
        (&admin, "?status=continuing", &["G", "T", "W"]),
        (&admin, "?status=continuing&genre=Family", &["G", "T"]),
        (&admin, "?status=upcoming", &[]),
        (&kids, "", &["A", "H", "T", "W", "#"]),
        (&kids, "?genre=Family", &["H", "T", "#"]),
        (&kids, "?status=continuing&genre=Family", &["T"]),
    ] {
        assert_letters(client, &format!("{letters}{query}"), expected).await;
    }

    for (client, query, expected) in [
        (&admin, "letter=T", Some("Tango")),
        (&admin, "letter=T&genre=Family", Some("Tiny Toons")),
        (&admin, "letter=T&status=continuing", Some("Toybox")),
        (&admin, "letter=A&status=continuing", None),
        (&admin, "letter=B&genre=Family", None),
        (
            &admin,
            "letter=G&status=continuing&genre=Family",
            Some("Grim Family"),
        ),
        (&kids, "letter=G&status=continuing&genre=Family", None),
        (
            &kids,
            "letter=T&status=continuing&genre=Family",
            Some("Toybox"),
        ),
    ] {
        assert_first(client, &format!("{first}?{query}"), expected).await;
    }
}

/// (title, has a file, want_status)
const SHELF: [(&str, bool, &str); 5] = [
    ("Anvil", true, "none"),
    ("Anchor", false, "searching"),
    ("Bellows", false, "none"),
    ("Chisel", true, "wanted"),
    ("Drill", false, "wanted"),
];

async fn titles(client: &TestClient, path: &str) -> Vec<String> {
    let resp = client.get(path).await;
    resp.assert_ok();
    resp.json::<Value>()["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["title"].as_str().unwrap().to_string())
        .collect()
}

async fn assert_narrowed(client: &TestClient, list: &str) {
    for (query, expected) in [
        ("is_in_library=true", &["Anvil", "Chisel"][..]),
        ("wanted=true", &["Anchor", "Chisel", "Drill"]),
        ("wanted=true&is_in_library=false", &["Anchor", "Drill"]),
        ("wanted=false", &["Anvil", "Bellows"]),
        ("search=an", &["Anchor", "Anvil"]),
        ("search=an&is_in_library=true", &["Anvil"]),
    ] {
        assert_eq!(titles(client, &format!("{list}?{query}")).await, expected);
        let mut letters: Vec<&str> = expected.iter().map(|t| &t[..1]).collect();
        letters.dedup();
        assert_letters(
            client,
            &format!("{list}/available-letters?{query}"),
            &letters,
        )
        .await;
        for letter in ["A", "B", "C", "D"] {
            let first = expected.iter().find(|t| t.starts_with(letter)).copied();
            let path = format!("{list}/first-by-letter?letter={letter}&{query}");
            assert_first(client, &path, first).await;
            if let Some(first) = first {
                let id = client.get(&path).await.json::<Value>()["id"].clone();
                let around = format!("{list}?around={}&{query}", id.as_str().unwrap());
                let rest = expected.iter().position(|t| *t == first).unwrap();
                assert_eq!(titles(client, &around).await, expected[rest..], "{path}");
                let page: Value = client.get(&around).await.json();
                assert_eq!(page["offset"], rest, "{around}");
                assert_eq!(page["total_count"], expected.len(), "{around}");
            }
        }
    }
}

#[tokio::test]
async fn movie_list_bar_and_jump_agree_under_every_filter() {
    let server = TestServer::start_api_only().await;
    for (title, held, want) in SHELF {
        let id = seed_movie(&server, title, None, &["Action"], None).await;
        sqlx::query("UPDATE movies SET want_status = $2 WHERE id = $1")
            .bind(id)
            .bind(want)
            .execute(&server.pool)
            .await
            .unwrap();
        // seed_movie files every title it makes.
        if !held {
            sqlx::query("DELETE FROM movie_files WHERE movie_id = $1")
                .bind(id)
                .execute(&server.pool)
                .await
                .unwrap();
        }
    }
    assert_narrowed(&server.admin_client(), "/api/v1/admin/movies").await;
}

#[tokio::test]
async fn show_list_bar_and_jump_agree_under_every_filter() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    for (title, held, want) in SHELF {
        let show = create_show(&server, title).await;
        let season = create_season(pool, show, 1).await;
        let episode = create_episode(pool, season, 1).await;
        sqlx::query("UPDATE tv_episodes SET want_status = $2 WHERE id = $1")
            .bind(episode)
            .bind(want)
            .execute(pool)
            .await
            .unwrap();
        if held {
            create_stub_episode_file(pool, episode).await;
        }
    }
    let client = server.admin_client();
    assert_narrowed(&client, "/api/v1/admin/tv/shows").await;

    for (title, status) in [
        ("Anvil", "ended"),
        ("Chisel", "canceled"),
        ("Drill", "continuing"),
    ] {
        sqlx::query("UPDATE tv_shows SET status = $2 WHERE title = $1")
            .bind(title)
            .bind(status)
            .execute(pool)
            .await
            .unwrap();
    }
    assert_eq!(
        titles(&client, "/api/v1/admin/tv/shows?status=ended,canceled").await,
        ["Anvil", "Chisel"]
    );
}

#[tokio::test]
async fn facets_count_what_the_other_filters_leave() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    for (title, genres, want) in [
        ("Alpha", &["Action", "Drama"][..], "wanted"),
        ("Beta", &["Action"], "none"),
        ("Gamma", &["Drama"], "none"),
    ] {
        let id = seed_movie(&server, title, None, genres, None).await;
        sqlx::query("UPDATE movies SET want_status = $2 WHERE id = $1")
            .bind(id)
            .bind(want)
            .execute(&server.pool)
            .await
            .unwrap();
    }
    let bucket = |value: &str, count: i64| json!({ "value": value, "count": count });
    for (query, genres, status) in [
        (
            "",
            json!([bucket("Action", 2), bucket("Drama", 2)]),
            json!([bucket("none", 2), bucket("wanted", 1)]),
        ),
        (
            "?genre=Action",
            json!([bucket("Action", 2), bucket("Drama", 2)]),
            json!([bucket("none", 1), bucket("wanted", 1)]),
        ),
        (
            "?wanted=true",
            json!([bucket("Action", 1), bucket("Drama", 1)]),
            json!([bucket("none", 2), bucket("wanted", 1)]),
        ),
    ] {
        let facets: Value = client
            .get(&format!("/api/v1/admin/movies/facets{query}"))
            .await
            .json();
        assert_eq!(facets["genres"], genres, "{query}");
        assert_eq!(facets["status"], status, "{query}");
    }
}

#[tokio::test]
async fn book_bar_and_jump_honour_the_want_filter() {
    let server = TestServer::start_api_only().await;
    for (title, want) in [
        ("Anchor", "searching"),
        ("Axe", "wanted"),
        ("Bellows", "pending"),
    ] {
        sqlx::query("INSERT INTO books (id, title, want_status) VALUES ($1, $2, $3)")
            .bind(Uuid::now_v7())
            .bind(title)
            .bind(want)
            .execute(&server.pool)
            .await
            .unwrap();
    }
    let client = server.admin_client();
    let list = "/api/v1/library/books";
    for (want, expected, a) in [
        ("active", &["Anchor", "Axe"][..], Some("Anchor")),
        ("library_visible", &["Anchor", "Axe"], Some("Anchor")),
        ("wanted", &["Axe"], Some("Axe")),
        ("pending", &["Bellows"], None),
    ] {
        let query = format!("want_status={want}");
        assert_eq!(titles(&client, &format!("{list}?{query}")).await, expected);
        assert_letters(
            &client,
            &format!("{list}/available-letters?{query}"),
            &[&expected[0][..1]],
        )
        .await;
        assert_first(
            &client,
            &format!("{list}/first-by-letter?letter=A&{query}"),
            a,
        )
        .await;
    }
}

#[tokio::test]
async fn books_narrow_by_genre_everywhere() {
    let server = TestServer::start_api_only().await;
    let held = create_book(&server, "Anvil").await;
    let spoken = create_book(&server, "Bellows").await;
    let other = create_book(&server, "Chisel").await;
    create_stub_book_file(&server.pool, held).await;
    create_stub_book_file(&server.pool, other).await;
    sqlx::query("UPDATE books SET want_status = 'wanted', want_format = 'audiobook' WHERE id = $1")
        .bind(spoken)
        .execute(&server.pool)
        .await
        .unwrap();
    for (book, genres) in [
        (held, &["Fantasy", "Horror"][..]),
        (spoken, &["Fantasy"]),
        (other, &["Horror"]),
    ] {
        let genres: Vec<String> = genres.iter().map(|g| g.to_string()).collect();
        kobbler_db::repositories::genres::set_book_genres(&server.pool, book, &genres)
            .await
            .unwrap();
    }
    let client = server.admin_client();
    let list = "/api/v1/library/books";
    for (query, expected) in [
        ("genre=Fantasy", &["Anvil", "Bellows"][..]),
        ("genre=fantasy&in_library=true", &["Anvil"]),
        ("genre=Fantasy&format=audiobook", &["Bellows"]),
        (
            "genre=Horror&want_status=library_visible",
            &["Anvil", "Chisel"],
        ),
        ("genre=Western", &[]),
    ] {
        assert_eq!(titles(&client, &format!("{list}?{query}")).await, expected);
        let letters: Vec<&str> = expected.iter().map(|t| &t[..1]).collect();
        assert_letters(
            &client,
            &format!("{list}/available-letters?{query}"),
            &letters,
        )
        .await;
        let b = expected.iter().find(|t| t.starts_with('B')).copied();
        assert_first(
            &client,
            &format!("{list}/first-by-letter?letter=B&{query}"),
            b,
        )
        .await;
    }

    for (query, expected) in [
        ("", &[("Fantasy", 2), ("Horror", 2)][..]),
        ("?format=ebook", &[("Fantasy", 1), ("Horror", 2)]),
        ("?format=audiobook", &[("Fantasy", 1)]),
    ] {
        let genres: Value = client
            .get(&format!("/api/v1/library/genres{query}"))
            .await
            .json();
        let counts: Vec<(&str, i64)> = genres
            .as_array()
            .unwrap()
            .iter()
            .map(|g| {
                (
                    g["name"].as_str().unwrap(),
                    g["book_count"].as_i64().unwrap(),
                )
            })
            .collect();
        assert_eq!(counts, expected, "{query}");
    }
}

#[tokio::test]
async fn an_order_the_list_does_not_have_is_refused() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let (movies, shows) = ("/api/v1/admin/movies", "/api/v1/admin/tv/shows");
    let (books, leagues) = ("/api/v1/library/books", "/api/v1/admin/sports/leagues");
    for (list, sort, known) in [
        (movies, "title", true),
        (movies, "year_desc,title_desc", true),
        (movies, "bogus", false),
        (movies, "next_airing", false),
        (shows, "next_airing,created_at", true),
        (shows, "title,", false),
        (leagues, "size_desc,title", true),
        (leagues, "bogus", false),
        (books, "created_at", true),
        (books, "created_at,title", true),
        (books, "rating_desc", false),
    ] {
        let status = client.get(&format!("{list}?sort={sort}")).await.status;
        let expected = match known {
            true => StatusCode::OK,
            false => StatusCode::BAD_REQUEST,
        };
        assert_eq!(status, expected, "{list}?sort={sort}");
    }
}

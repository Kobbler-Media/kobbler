use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use time::macros::date;
use uuid::Uuid;

async fn create_show(server: &TestServer, title: &str) -> Uuid {
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/tv/shows",
            &json!({ "title": title, "year": 2024 }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let json: Value = resp.json();
    json["id"].as_str().unwrap().parse().unwrap()
}

async fn create_season(pool: &sqlx::PgPool, show_id: Uuid, season_num: i32) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
         VALUES ($1, $2, $3, $4, false)",
    )
    .bind(id)
    .bind(show_id)
    .bind(season_num.to_string())
    .bind(season_num)
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn create_episode_with_air_date(
    pool: &sqlx::PgPool,
    season_id: Uuid,
    episode_num: i32,
    air_date: time::Date,
) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title, air_date)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(id)
    .bind(season_id)
    .bind(episode_num.to_string())
    .bind(episode_num)
    .bind(format!("Episode {episode_num}"))
    .bind(air_date)
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn get_calendar(server: &TestServer, from: &str, to: &str) -> Value {
    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/calendar?from={from}&to={to}"))
        .await;
    resp.assert_ok();
    resp.json()
}

#[tokio::test]
async fn test_calendar_sport_link_uses_events_route() {
    // Sport calendar items must link to /sports/events/{id} — the actual
    // SvelteKit route is web-v2/src/routes/(app)/sports/events/[id]; using
    // /sports/episodes/{id} 404s on the frontend.
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;

    let show_id = create_show(&server, "F1 2024").await;
    sqlx::query("UPDATE tv_shows SET content_category = 'sport' WHERE id = $1")
        .bind(show_id)
        .execute(pool)
        .await
        .unwrap();

    let season_id = create_season(pool, show_id, 1).await;
    let air = date!(2024 - 06 - 15);
    let ep = create_episode_with_air_date(pool, season_id, 1, air).await;

    let json = get_calendar(&server, "2024-06-01", "2024-07-01").await;
    let items = json["items"].as_array().unwrap();
    let sport = items
        .iter()
        .find(|i| i["id"] == ep.to_string())
        .expect("expected sport item in calendar");

    assert_eq!(sport["media_type"], "sport");
    assert_eq!(sport["link"], format!("/sports/events/{ep}"));
}

#[tokio::test]
async fn test_calendar_sport_subtitle_omits_tv_episode_format() {
    // Sport events must not show the TV-style "S{season}E{episode_id} - ..."
    // prefix — episode_identifier is an opaque event id (e.g. "evt-2403662")
    // that's noise to users. The subtitle should just be the event name.
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;

    let show_id = create_show(&server, "SBK").await;
    sqlx::query("UPDATE tv_shows SET content_category = 'sport' WHERE id = $1")
        .bind(show_id)
        .execute(pool)
        .await
        .unwrap();

    let season_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
         VALUES ($1, $2, '2026', 1, false)",
    )
    .bind(season_id)
    .bind(show_id)
    .execute(pool)
    .await
    .unwrap();

    let ep = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title, air_date)
         VALUES ($1, $2, 'evt-2403662', 1, 'Motul Hungarian Round Race 1', $3)",
    )
    .bind(ep)
    .bind(season_id)
    .bind(date!(2026 - 05 - 02))
    .execute(pool)
    .await
    .unwrap();

    let json = get_calendar(&server, "2026-05-01", "2026-06-01").await;
    let items = json["items"].as_array().unwrap();
    let sport = items
        .iter()
        .find(|i| i["id"] == ep.to_string())
        .expect("expected sport item in calendar");

    let subtitle = sport["subtitle"].as_str().unwrap();
    // Matches dashboard's format_sport_label: "{year} {event title}",
    // with the show title prefix stripped if present.
    assert_eq!(subtitle, "2026 Motul Hungarian Round Race 1");
    assert!(
        !subtitle.contains("evt-"),
        "sport subtitle leaked event identifier: {subtitle}"
    );
    assert!(
        !subtitle.contains("E2026") && !subtitle.contains("S2026E"),
        "sport subtitle used TV-style SxxExx format: {subtitle}"
    );
}

#[tokio::test]
async fn test_calendar_sport_subtitle_falls_back_to_season_when_no_title() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;

    let show_id = create_show(&server, "F1").await;
    sqlx::query("UPDATE tv_shows SET content_category = 'sport' WHERE id = $1")
        .bind(show_id)
        .execute(pool)
        .await
        .unwrap();

    let season_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
         VALUES ($1, $2, '2026', 1, false)",
    )
    .bind(season_id)
    .bind(show_id)
    .execute(pool)
    .await
    .unwrap();

    let ep = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, air_date)
         VALUES ($1, $2, 'evt-99', 1, $3)",
    )
    .bind(ep)
    .bind(season_id)
    .bind(date!(2026 - 05 - 02))
    .execute(pool)
    .await
    .unwrap();

    let json = get_calendar(&server, "2026-05-01", "2026-06-01").await;
    let items = json["items"].as_array().unwrap();
    let sport = items
        .iter()
        .find(|i| i["id"] == ep.to_string())
        .expect("expected sport item in calendar");

    assert_eq!(sport["subtitle"].as_str().unwrap(), "2026");
}

#[tokio::test]
async fn test_calendar_tv_link_uses_episodes_route() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;

    // Wants nothing: every library show is on the calendar.
    let show_id = create_show(&server, "Breaking Bad").await;

    let season_id = create_season(pool, show_id, 1).await;
    let air = date!(2024 - 06 - 15);
    let ep = create_episode_with_air_date(pool, season_id, 1, air).await;

    let json = get_calendar(&server, "2024-06-01", "2024-07-01").await;
    let items = json["items"].as_array().unwrap();
    let tv = items
        .iter()
        .find(|i| i["id"] == ep.to_string())
        .expect("expected tv item in calendar");

    assert_eq!(tv["media_type"], "tv");
    assert_eq!(tv["link"], format!("/tv/episodes/{ep}"));
}

#[tokio::test]
async fn episodes_out_on_the_same_day_are_in_episode_order() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let air = date!(2024 - 06 - 15);

    for category in ["tv", "sport"] {
        let show = create_show(&server, &format!("Drop {category}")).await;
        sqlx::query("UPDATE tv_shows SET content_category = $1 WHERE id = $2")
            .bind(category)
            .bind(show)
            .execute(pool)
            .await
            .unwrap();
        let second = create_season(pool, show, 2).await;
        let first = create_season(pool, show, 1).await;
        let s2e1 = create_episode_with_air_date(pool, second, 1, air).await;
        let s1e10 = create_episode_with_air_date(pool, first, 10, air).await;
        let s1e2 = create_episode_with_air_date(pool, first, 2, air).await;
        let s1e1 = create_episode_with_air_date(pool, first, 1, air).await;

        let json = get_calendar(&server, "2024-06-01", "2024-07-01").await;
        let ids: Vec<&str> = json["items"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|i| i["media_type"] == category)
            .map(|i| i["id"].as_str().unwrap())
            .collect();
        assert_eq!(
            ids,
            [s1e1, s1e2, s1e10, s2e1].map(|id| id.to_string()),
            "{category}"
        );
    }
}

#[tokio::test]
async fn test_calendar_book_link_uses_books_route() {
    // Book calendar items must link to /library/books/{id}; the route
    // /library/{id} doesn't exist on the frontend.
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;

    let book_id = create_book(&server, "Wandering Inn 11").await;
    let release = date!(2024 - 06 - 15);
    sqlx::query("UPDATE books SET release_date = $1, want_status = 'wanted' WHERE id = $2")
        .bind(release)
        .bind(book_id)
        .execute(pool)
        .await
        .unwrap();

    let json = get_calendar(&server, "2024-06-01", "2024-07-01").await;
    let items = json["items"].as_array().unwrap();
    let book = items
        .iter()
        .find(|i| i["id"] == book_id.to_string())
        .expect("expected book item in calendar");

    assert_eq!(book["media_type"], "book");
    assert_eq!(book["link"], format!("/library/books/{book_id}"));
}

#[tokio::test]
async fn only_titles_still_being_chased_are_on_the_calendar() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let release = date!(2024 - 06 - 15);
    let mut shown = Vec::new();
    for (status, expected) in [
        ("wanted", true),
        ("watching", true),
        ("search_failed", true),
        ("pending", false),
        ("skipped", false),
        ("none", false),
    ] {
        let book = create_book(&server, &format!("Book {status}")).await;
        sqlx::query("UPDATE books SET release_date = $1, want_status = $2 WHERE id = $3")
            .bind(release)
            .bind(status)
            .bind(book)
            .execute(pool)
            .await
            .unwrap();
        shown.push((book.to_string(), status, expected));
    }
    for (status, expected) in [("watching", true), ("imported", false), ("none", false)] {
        let movie = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO movies (id, title, release_date, want_status) VALUES ($1, $2, $3, $4)",
        )
        .bind(movie)
        .bind(format!("Film {status}"))
        .bind(release)
        .bind(status)
        .execute(pool)
        .await
        .unwrap();
        shown.push((movie.to_string(), status, expected));
    }

    let json = get_calendar(&server, "2024-06-01", "2024-07-01").await;
    let items = json["items"].as_array().unwrap();
    for (id, status, expected) in shown {
        let found = items.iter().any(|i| i["id"] == id.as_str());
        assert_eq!(found, expected, "want status {status}");
    }
}

#[tokio::test]
async fn a_watchlisted_movie_is_on_the_calendar_without_being_wanted() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;

    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/movies",
            &json!({ "title": "Dune Part Three", "year": 2026 }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let movie: Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    sqlx::query("UPDATE movies SET release_date = $1, want_status = 'none' WHERE id = $2")
        .bind(date!(2026 - 12 - 18))
        .bind(movie)
        .execute(pool)
        .await
        .unwrap();

    let on_calendar = |json: &Value| {
        json["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|i| i["id"] == movie.to_string())
    };
    assert!(
        !on_calendar(&get_calendar(&server, "2026-12-01", "2027-01-01").await),
        "an unwanted movie with no file and on no watchlist stays off"
    );

    let user: Uuid = sqlx::query_scalar("SELECT id FROM users LIMIT 1")
        .fetch_one(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO watchlist_items (user_id, media_type, media_id) VALUES ($1, 'movie', $2)",
    )
    .bind(user)
    .bind(movie)
    .execute(pool)
    .await
    .unwrap();
    assert!(on_calendar(
        &get_calendar(&server, "2026-12-01", "2027-01-01").await
    ));
}

#[tokio::test]
async fn items_say_whether_they_are_held_and_seen_by_the_viewer() {
    let server = TestServer::start_api_only().await;
    let pool = &server.pool;
    let admin = server.admin_client();
    let other = create_user_client(&server, "viewer@test.local", "viewer").await;

    let show = create_show(&server, "Dexter").await;
    let season = create_season(pool, show, 1).await;
    let seen = create_episode_with_air_date(pool, season, 1, date!(2026 - 01 - 10)).await;
    let held = create_episode_with_air_date(pool, season, 2, date!(2026 - 01 - 11)).await;
    let neither = create_episode_with_air_date(pool, season, 3, date!(2026 - 01 - 12)).await;
    create_stub_episode_file(pool, held).await;

    let movie = create_dated(
        pool,
        "INSERT INTO movies (id, title, release_date) VALUES ($1, 'Film', '2026-01-13')",
    )
    .await;
    create_stub_movie_file(pool, movie).await;
    let book = create_dated(pool, "INSERT INTO books (id, title, want_status, release_date) VALUES ($1, 'Book', 'wanted', '2026-01-14')").await;
    create_stub_book_file(pool, book).await;

    for path in [
        format!("/api/v1/admin/tv/episodes/{seen}/watch-state"),
        format!("/api/v1/admin/movies/{movie}/watch-state"),
    ] {
        admin
            .put_json(&path, &json!({ "watched": true }))
            .await
            .assert_ok();
    }
    sqlx::query(
        "INSERT INTO user_book_data (id, user_id, book_id, reading_status)
         VALUES (gen_random_uuid(), $1, $2, 'finished')",
    )
    .bind(get_admin_user_id(&server).await)
    .bind(book)
    .execute(pool)
    .await
    .unwrap();

    for (client, sees) in [(&admin, true), (&other, false)] {
        let json: Value = client
            .get("/api/v1/admin/calendar?from=2026-01-01&to=2026-02-01")
            .await
            .json();
        for (id, in_library, watched) in [
            (seen, false, sees),
            (held, true, false),
            (neither, false, false),
            (movie, true, sees),
            (book, true, sees),
        ] {
            let item = json["items"]
                .as_array()
                .unwrap()
                .iter()
                .find(|i| i["id"] == id.to_string())
                .unwrap();
            assert_eq!(item["in_library"], in_library, "{item}");
            assert_eq!(item["watched"], watched, "{item}");
        }
    }
}

async fn create_dated(pool: &sqlx::PgPool, sql: &'static str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(sql).bind(id).execute(pool).await.unwrap();
    id
}

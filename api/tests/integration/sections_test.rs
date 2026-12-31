//! Sections that are off for everyone or hidden by one person, and the menu they make.

use crate::common::*;
use crate::dashboard_test::{create_episode, create_movie, create_season, create_show};
use crate::kids_mode_test::kids_client;
use futures_util::StreamExt;
use kobbler_core::sections::DEFAULT_MENU;
use kobbler_core::sse_client::{SseEvent, SseStream};
use kobbler_search::search::MeiliState;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const EVERYTHING: [&str; 5] = [
    "Marker Film",
    "Marker Show",
    "Marker League",
    "Marker Ebook",
    "Marker Audiobook",
];

async fn exec(server: &TestServer, sql: &'static str, id: Uuid) {
    let done = sqlx::query(sql)
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
    assert!(done.rows_affected() > 0, "{sql}");
}

/// One title of each kind: in the library, in progress for every user, out today, and on
/// every watchlist it can be on.
async fn one_of_everything(server: &TestServer) {
    let film = create_movie(server, "Marker Film").await;
    create_stub_movie_file(&server.pool, film).await;
    exec(
        server,
        "UPDATE movies SET release_date = CURRENT_DATE WHERE id = $1",
        film,
    )
    .await;
    exec(
        server,
        "INSERT INTO movie_watch_states (movie_id, user_id, watched, position_seconds)
         SELECT $1, id, false, 600 FROM users",
        film,
    )
    .await;
    exec(
        server,
        "INSERT INTO watchlist_items (user_id, media_type, media_id)
         SELECT id, 'movie', $1 FROM users",
        film,
    )
    .await;
    for title in ["Marker Show", "Marker League"] {
        let show = create_show(server, title).await;
        let season = create_season(&server.pool, show, 1).await;
        let episode = create_episode(&server.pool, season, 1).await;
        create_stub_episode_file(&server.pool, episode).await;
        exec(
            server,
            "UPDATE tv_episodes SET air_date = CURRENT_DATE WHERE id = $1",
            episode,
        )
        .await;
        exec(
            server,
            "INSERT INTO tv_watch_states (episode_id, user_id, watched, position_seconds)
             SELECT $1, id, false, 600 FROM users",
            episode,
        )
        .await;
        let next = create_episode(&server.pool, season, 2).await;
        exec(
            server,
            "UPDATE tv_episodes SET air_date = CURRENT_DATE + 3 WHERE id = $1",
            next,
        )
        .await;
        exec(
            server,
            "INSERT INTO watchlist_items (user_id, media_type, media_id)
             SELECT id, 'show', $1 FROM users",
            show,
        )
        .await;
        if title == "Marker League" {
            exec(
                server,
                "UPDATE tv_shows SET content_category = 'sport' WHERE id = $1",
                show,
            )
            .await;
        }
    }
    for title in ["Marker Ebook", "Marker Audiobook"] {
        let book = create_book(server, title).await;
        match title {
            "Marker Ebook" => {
                create_stub_book_file(&server.pool, book).await;
            }
            _ => add_audiobook_file(server, book).await,
        }
        exec(
            server,
            "UPDATE books SET release_date = CURRENT_DATE WHERE id = $1",
            book,
        )
        .await;
        exec(
            server,
            "INSERT INTO user_book_data (book_id, user_id, reading_status, reading_status_updated_at)
             SELECT $1, id, 'reading', NOW() FROM users",
            book,
        )
        .await;
    }
}

/// Which of the titles each feed mentions.
async fn feeds(client: &TestClient) -> Vec<(&'static str, BTreeSet<&'static str>)> {
    let today = time::OffsetDateTime::now_utc().date();
    let calendar = format!(
        "/api/v1/admin/calendar?from={}&to={}",
        today - time::Duration::days(1),
        today + time::Duration::days(2)
    );
    let mut seen = Vec::new();
    for (name, url) in [
        ("home", "/api/v1/admin/discover"),
        ("dashboard", "/api/v1/admin/dashboard"),
        ("upcoming", "/api/v1/admin/up-next/upcoming"),
        ("watchlist", "/api/v1/admin/watchlist"),
        ("calendar", &calendar),
    ] {
        let resp = client.get(url).await;
        resp.assert_ok();
        let body = resp.json::<Value>().to_string();
        seen.push((
            name,
            EVERYTHING
                .into_iter()
                .filter(|t| body.contains(t))
                .collect(),
        ));
    }
    seen
}

async fn turn_off(server: &TestServer, sections: &[&str]) {
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "disabled_sections": sections }),
        )
        .await
        .assert_ok();
}

async fn set_menu(client: &TestClient, order: &[&str], hidden: &[&str]) -> TestResponse {
    client
        .put_json(
            "/api/v1/admin/me/menu",
            &json!({ "order": order, "hidden": hidden }),
        )
        .await
}

fn entries(body: &Value) -> Vec<(String, bool)> {
    body["menu"]
        .as_array()
        .expect("menu")
        .iter()
        .map(|e| {
            (
                e["id"].as_str().unwrap().to_string(),
                e["hidden"].as_bool().unwrap(),
            )
        })
        .collect()
}

async fn my_menu(client: &TestClient) -> Vec<(String, bool)> {
    let resp = client.get("/api/v1/admin/me").await;
    resp.assert_ok();
    entries(&resp.json())
}

fn default_menu() -> Vec<(String, bool)> {
    DEFAULT_MENU.map(|id| (id.to_string(), false)).to_vec()
}

#[tokio::test]
async fn every_feed_leaves_out_what_is_off_or_hidden() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.local", "viewer").await;
    one_of_everything(&server).await;

    let everything = feeds(&viewer).await;
    let shown = |feed: &str| {
        everything
            .iter()
            .find(|(name, _)| *name == feed)
            .unwrap()
            .1
            .clone()
    };
    for (feed, titles) in [
        ("home", &EVERYTHING[..]),
        ("dashboard", &EVERYTHING[..]),
        ("upcoming", &["Marker Show", "Marker League"][..]),
        (
            "watchlist",
            &["Marker Film", "Marker Show", "Marker League"][..],
        ),
        ("calendar", &EVERYTHING[..]),
    ] {
        assert_eq!(shown(feed), titles.iter().copied().collect(), "{feed}");
    }

    let off: [(&[&str], &[&str]); 7] = [
        (&["movies"], &["Marker Film"]),
        (&["tv"], &["Marker Show"]),
        (&["sports"], &["Marker League"]),
        (&["tv", "sports"], &["Marker Show", "Marker League"]),
        (
            &["books", "audiobooks"],
            &["Marker Ebook", "Marker Audiobook"],
        ),
        (
            &["movies", "tv", "sports"],
            &["Marker Film", "Marker Show", "Marker League"],
        ),
        (
            &["movies", "tv", "sports", "books", "audiobooks"],
            &EVERYTHING,
        ),
    ];
    for (sections, gone) in off {
        let expected: Vec<_> = everything
            .iter()
            .map(|(name, titles)| {
                let left: BTreeSet<_> = titles
                    .iter()
                    .copied()
                    .filter(|t| !gone.contains(t))
                    .collect();
                (*name, left)
            })
            .collect();

        turn_off(&server, sections).await;
        assert_eq!(feeds(&viewer).await, expected, "{sections:?} off");
        turn_off(&server, &[]).await;

        set_menu(&viewer, &[], sections).await.assert_ok();
        assert_eq!(feeds(&viewer).await, expected, "{sections:?} hidden");
        assert_eq!(
            feeds(&server.admin_client()).await,
            everything,
            "{sections:?} hidden by someone else"
        );
        set_menu(&viewer, &[], &[]).await.assert_ok();
    }
}

#[tokio::test]
async fn one_reading_format_can_be_off_without_the_other() {
    let server = TestServer::start_api_only().await;
    one_of_everything(&server).await;
    let both = create_book(&server, "Marker Both").await;
    create_stub_book_file(&server.pool, both).await;
    add_audiobook_file(&server, both).await;
    exec(
        &server,
        "INSERT INTO user_book_data (book_id, user_id, reading_status)
         SELECT $1, id, 'reading' FROM users",
        both,
    )
    .await;

    for (off, gone, kept, opens) in [
        ("books", "Marker Ebook", "Marker Audiobook", "audiobook"),
        ("audiobooks", "Marker Audiobook", "Marker Ebook", "book"),
    ] {
        turn_off(&server, &[off, "movies", "tv"]).await;
        for url in ["/api/v1/admin/discover", "/api/v1/admin/dashboard"] {
            let body: Value = server.admin_client().get(url).await.json();
            let text = body.to_string();
            assert!(!text.contains(gone), "{off} off, {url}");
            assert!(text.contains(kept), "{off} off, {url}");
            let row = body["read_next"]
                .as_array()
                .unwrap()
                .iter()
                .find(|b| b["title"] == "Marker Both")
                .expect("a book in both formats stays");
            assert_eq!(row["media_type"], opens, "{off} off, {url}");
        }
    }
}

#[tokio::test]
async fn home_gains_rows_only_without_films_and_tv() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.local", "viewer").await;
    one_of_everything(&server).await;
    let rows = [
        "read_next",
        "recent_ebooks",
        "recent_audiobooks",
        "recent_sports",
    ];
    for (hidden, extra) in [
        (&[][..], false),
        (&["movies"], false),
        (&["tv"], false),
        (&["movies", "tv"], true),
    ] {
        set_menu(&viewer, &[], hidden).await.assert_ok();
        let home: Value = viewer.get("/api/v1/admin/discover").await.json();
        for row in rows {
            let filled = !home[row].as_array().unwrap().is_empty();
            assert_eq!(filled, extra, "{row} with {hidden:?} hidden");
        }
    }
}

#[tokio::test]
async fn home_offers_the_next_book_in_a_series() {
    let server = TestServer::start_api_only().await;
    let mut books = Vec::new();
    for (i, title) in ["First", "Second", "Third", "Fourth"].iter().enumerate() {
        books.push(create_book_in_series(&server, title, "Marker Saga", i as i32 + 1).await);
    }
    // The second is not in the library, so the third is next.
    create_stub_book_file(&server.pool, books[0]).await;
    create_stub_book_file(&server.pool, books[2]).await;
    add_audiobook_file(&server, books[3]).await;
    let next = async || -> Vec<(String, String)> {
        let resp = server.admin_client().get("/api/v1/admin/discover").await;
        resp.assert_ok();
        resp.json::<Value>()["next_in_series"]
            .as_array()
            .unwrap()
            .iter()
            .map(|b| {
                let text = |k: &str| b[k].as_str().unwrap().to_string();
                (text("title"), text("media_type"))
            })
            .collect()
    };
    let own = |title: &str, kind: &str| vec![(title.to_string(), kind.to_string())];
    turn_off(&server, &["movies", "tv"]).await;
    assert!(next().await.is_empty(), "nothing finished yet");

    exec(
        &server,
        "INSERT INTO user_book_data (book_id, user_id, reading_status, reading_status_updated_at)
         SELECT $1, id, 'finished', NOW() FROM users",
        books[0],
    )
    .await;
    assert_eq!(next().await, own("Third", "book"));

    turn_off(&server, &["movies", "tv", "books"]).await;
    assert_eq!(next().await, own("Fourth", "audiobook"));
    turn_off(&server, &["movies", "tv", "books", "audiobooks"]).await;
    assert!(next().await.is_empty());
    turn_off(&server, &["movies", "tv"]).await;

    exec(
        &server,
        "INSERT INTO user_book_data (book_id, user_id, reading_status)
         SELECT $1, id, 'reading' FROM users",
        books[2],
    )
    .await;
    assert!(next().await.is_empty(), "already reading the next one");
}

#[tokio::test]
async fn a_menu_is_kept_per_person_and_can_be_reset() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.local", "viewer").await;
    assert_eq!(my_menu(&viewer).await, default_menu());
    let ordered = async || -> bool {
        let me: Value = viewer.get("/api/v1/admin/me").await.json();
        me["menu_ordered"].as_bool().unwrap()
    };
    set_menu(&viewer, &[], &["books"]).await.assert_ok();
    assert!(!ordered().await, "hiding is not ordering");

    let mut order = DEFAULT_MENU.to_vec();
    order.rotate_right(1);
    let saved = set_menu(&viewer, &order, &["iptv", "calendar"]).await;
    saved.assert_ok();
    let expected: Vec<_> = order
        .iter()
        .map(|id| (id.to_string(), ["iptv", "calendar"].contains(id)))
        .collect();
    let body: Value = saved.json();
    assert_eq!(entries(&body), expected);
    assert_eq!(body["menu_ordered"], true);
    assert!(ordered().await);
    assert_eq!(my_menu(&viewer).await, expected);
    assert_eq!(my_menu(&server.admin_client()).await, default_menu());

    turn_off(&server, &["books"]).await;
    let ids: Vec<_> = my_menu(&viewer).await.into_iter().map(|e| e.0).collect();
    assert!(!ids.contains(&"books".to_string()));
    turn_off(&server, &[]).await;
    assert_eq!(my_menu(&viewer).await, expected, "the order survives");

    set_menu(&viewer, &[], &[]).await.assert_ok();
    assert_eq!(my_menu(&viewer).await, default_menu());
}

#[tokio::test]
async fn a_bad_menu_or_section_is_refused() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    for (order, hidden) in [
        (&["radio"][..], &[][..]),
        (&["tv", "tv"][..], &[][..]),
        (&[][..], &["home"][..]),
    ] {
        set_menu(&admin, order, hidden)
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    assert_eq!(my_menu(&admin).await, default_menu());
    set_menu(&server.api_client(), &[], &["tv"])
        .await
        .assert_status(StatusCode::UNAUTHORIZED);

    admin
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "disabled_sections": ["radio"] }),
        )
        .await
        .assert_status(StatusCode::UNPROCESSABLE_ENTITY);
    create_user_client(&server, "viewer@test.local", "viewer")
        .await
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "disabled_sections": ["tv"] }),
        )
        .await
        .assert_status(StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn a_kids_menu_has_no_sections_the_server_refuses_it() {
    let server = TestServer::start_api_only().await;
    let kid = kids_client(&server, "kid@test.local").await;
    let ids: Vec<_> = my_menu(&kid).await.into_iter().map(|e| e.0).collect();
    let expected: Vec<_> = DEFAULT_MENU
        .into_iter()
        .filter(|id| !["discover", "sports", "livetv", "iptv"].contains(id))
        .collect();
    assert_eq!(ids, expected);
}

async fn next_menu(events: &mut SseStream) -> Vec<(String, bool)> {
    tokio::time::timeout(Duration::from_secs(3), async {
        loop {
            if let Some(Ok(SseEvent::Message { event, data })) = events.next().await
                && event == "menu_changed"
            {
                return entries(&serde_json::from_str(&data).unwrap());
            }
        }
    })
    .await
    .expect("no menu_changed event")
}

#[tokio::test]
async fn open_clients_are_sent_their_own_menu_when_it_changes() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.local", "viewer").await;
    let request = reqwest::Client::new()
        .get(format!("{}/api/v1/admin/events", server.api_url))
        .header("Authorization", format!("Bearer {}", server.admin_token));
    let mut events = SseStream::connect(request).await.expect("events stream");
    while !matches!(events.next().await, Some(Ok(SseEvent::Open))) {}

    // Someone else's menu is not this connection's business, so the first one it is sent
    // must be from the admin's own change.
    set_menu(&viewer, &[], &["movies"]).await.assert_ok();
    set_menu(&server.admin_client(), &[], &["tv"])
        .await
        .assert_ok();
    let hidden: Vec<_> = next_menu(&mut events)
        .await
        .into_iter()
        .filter(|e| e.1)
        .collect();
    assert_eq!(hidden, [("tv".to_string(), true)]);

    turn_off(&server, &["livetv"]).await;
    let ids: Vec<_> = next_menu(&mut events)
        .await
        .into_iter()
        .map(|e| e.0)
        .collect();
    assert!(!ids.contains(&"livetv".to_string()) && ids.contains(&"tv".to_string()));
}

#[tokio::test]
async fn search_asks_only_about_visible_sections() {
    let meili = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/multi-search"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "hits": [], "offset": 0, "limit": 50, "estimatedTotalHits": 0, "processingTimeMs": 1,
        })))
        .mount(&meili)
        .await;
    let search = MeiliState::new(&meili.uri(), "key").expect("meili");
    let server = TestServer::start_api_only_with_search(Arc::new(search)).await;

    let asked = async |hidden: &[&str]| -> (BTreeSet<String>, String) {
        set_menu(&server.admin_client(), &[], hidden)
            .await
            .assert_ok();
        let before = meili.received_requests().await.unwrap().len();
        server
            .admin_client()
            .get("/api/v1/admin/search?q=marker")
            .await
            .assert_ok();
        let queries: Vec<Value> = meili
            .received_requests()
            .await
            .unwrap()
            .iter()
            .skip(before)
            .flat_map(|r| {
                let body: Value = serde_json::from_slice(&r.body).unwrap();
                body["queries"].as_array().cloned().unwrap_or_default()
            })
            .collect();
        let filters = queries.iter().map(|q| q["filter"].to_string()).collect();
        let indexes = queries
            .iter()
            .map(|q| q["indexUid"].as_str().unwrap().to_string())
            .collect();
        (indexes, filters)
    };

    let (all, _) = asked(&[]).await;
    for (hidden, gone) in [
        (&["movies"][..], &["movies"][..]),
        (
            &["tv", "sports"],
            &["tv_shows", "tv_seasons", "tv_episodes"],
        ),
        (&["movies", "tv"], &["movies", "people"]),
        (
            &["books", "audiobooks"],
            &["books", "authors", "series", "genres"],
        ),
        (&["livetv", "iptv"], &["livetv_channels", "iptv_channels"]),
        (&["books"], &[]),
    ] {
        let expected: BTreeSet<_> = all
            .iter()
            .filter(|i| !gone.contains(&i.as_str()))
            .cloned()
            .collect();
        assert_eq!(expected.len(), all.len() - gone.len(), "{hidden:?}");
        assert_eq!(asked(hidden).await.0, expected, "{hidden:?}");
    }
    let only_audio = "NOT (has_ebook = true AND has_audiobook = false)";
    assert!(asked(&["books"]).await.1.contains(only_audio));
}

#[tokio::test]
async fn turning_a_section_back_on_starts_the_check_it_missed() {
    let server = TestServer::start_api_only().await;
    turn_off(&server, &["livetv", "iptv", "books"]).await;
    let before = want_wire::stream_tip(&server).await;
    turn_off(&server, &["iptv"]).await;
    for (job, started) in [
        ("livetv_guide_sync", 1),
        ("media_root_scan_check", 1),
        ("iptv_sync_check", 0),
    ] {
        let jobs = want_wire::jobs_of_type_since(&server, before, "kobbler", job).await;
        assert_eq!(jobs.len(), started, "{job}");
    }
}

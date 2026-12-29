//! What may put a title on Up Next, and what may not: the viewer's own watching and
//! watchlist do, their imported Stremio history does not, and everything expires.

use crate::common::*;
use crate::dashboard_test::{
    add_watchlist, create_episode, create_movie, create_season, create_show, get_discover,
    mark_watched, set_position,
};
use crate::kids_mode_test::kids_client;
use crate::up_next_cached_test::{cached_copy, cached_release};
use serde_json::{Value, json};
use std::collections::BTreeSet;
use uuid::Uuid;

async fn exec(server: &TestServer, sql: &'static str, id: Uuid) {
    let done = sqlx::query(sql)
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
    assert!(done.rows_affected() > 0, "{sql}");
}

fn titles(items: &Value) -> BTreeSet<String> {
    items
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["title"].as_str().unwrap().to_string())
        .collect()
}

fn set(names: &[&str]) -> BTreeSet<String> {
    names.iter().map(|n| n.to_string()).collect()
}

async fn watch_next(server: &TestServer) -> Value {
    get_discover(server).await["watch_next"].clone()
}

async fn upcoming(client: &TestClient) -> Vec<Value> {
    let resp = client.get("/api/v1/admin/up-next/upcoming").await;
    resp.assert_ok();
    resp.json::<Value>()["items"].as_array().unwrap().clone()
}

async fn air(server: &TestServer, episode: Uuid, days_from_now: i32) {
    sqlx::query("UPDATE tv_episodes SET air_date = CURRENT_DATE + $2::int WHERE id = $1")
        .bind(episode)
        .bind(days_from_now)
        .execute(&server.pool)
        .await
        .unwrap();
}

/// A show with one season and an episode per entry, airing that many days from now.
async fn show_airing(server: &TestServer, title: &str, days: &[i32]) -> (Uuid, Vec<Uuid>) {
    let show = create_show(server, title).await;
    let season = create_season(&server.pool, show, 1).await;
    let mut episodes = Vec::new();
    for (i, d) in days.iter().enumerate() {
        let id = create_episode(&server.pool, season, i as i32 + 1).await;
        air(server, id, *d).await;
        episodes.push(id);
    }
    (show, episodes)
}

const FROM_STREMIO: &str = "UPDATE tv_watch_states SET source = 'stremio' WHERE episode_id = $1";
const FROM_PLEX: &str = "UPDATE tv_watch_states SET source = 'plex' WHERE episode_id = $1";

#[tokio::test]
async fn stremio_imports_stay_off_up_next_until_the_show_is_watched_here() {
    let server = TestServer::start_api_only().await;
    let mut shows = Vec::new();
    for title in ["Imported", "Synced From Plex", "Continued Here"] {
        shows.push(
            show_airing(&server, title, &[-300, -290, -280, -270])
                .await
                .1,
        );
        mark_watched(&server, shows.last().unwrap()[0]).await;
    }
    exec(&server, FROM_STREMIO, shows[0][0]).await;
    exec(&server, FROM_PLEX, shows[1][0]).await;
    exec(&server, FROM_STREMIO, shows[2][0]).await;
    mark_watched(&server, shows[2][1]).await;

    let (_, resumed) = show_airing(&server, "Imported Resume Point", &[-300]).await;
    set_position(&server, resumed[0], 600).await;
    exec(&server, FROM_STREMIO, resumed[0]).await;
    let movie = create_movie(&server, "Imported Film").await;
    server
        .admin_client()
        .put_json(
            &format!("/api/v1/admin/movies/{movie}/watch-state"),
            &json!({ "watched": false, "position_seconds": 600 }),
        )
        .await
        .assert_ok();
    exec(
        &server,
        "UPDATE movie_watch_states SET source = 'stremio' WHERE movie_id = $1",
        movie,
    )
    .await;

    for (episode, copy) in [
        (shows[0][1], "imported"),
        (shows[1][1], "plex"),
        (shows[2][2], "continued"),
    ] {
        cached_release(&server, episode, copy, true).await;
    }

    let next = watch_next(&server).await;
    assert_eq!(titles(&next), set(&["Synced From Plex", "Continued Here"]));
    let continued = next
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["title"] == "Continued Here")
        .unwrap();
    assert_eq!(
        continued["media_id"],
        shows[2][2].to_string(),
        "where the viewer got to still counts what they saw in Stremio"
    );
}

#[tokio::test]
async fn watchlisted_titles_leave_up_next_when_ignored() {
    let server = TestServer::start_api_only().await;
    let released = |days: i32| format!("{{\"US\": {{\"digital\": \"{}\"}}}}", iso(days));
    // (title, added days ago, theatrical, home release, shows)
    let cases = [
        ("Added lately, old film", 2, -4000, None, true),
        ("Added long ago, old film", 60, -4000, None, false),
        (
            "Added long ago, out on digital lately",
            60,
            -90,
            Some(-5),
            true,
        ),
        ("In cinemas, digital to come", 2, -20, Some(40), false),
        ("Not out yet", 2, 50, None, false),
        ("Old film with a new disc to come", 2, -4000, Some(40), true),
    ];
    for (title, added, theatrical, home, _) in cases {
        let id = create_movie(&server, title).await;
        add_watchlist(&server, "movie", id).await;
        sqlx::query(
            "UPDATE movies SET release_date = CURRENT_DATE + $2::int, release_dates = $3::jsonb
             WHERE id = $1",
        )
        .bind(id)
        .bind(theatrical)
        .bind(home.map_or("{}".to_string(), released))
        .execute(&server.pool)
        .await
        .unwrap();
        backdate_watchlist(&server, id, added).await;
        if home.unwrap_or(theatrical) <= 0 || theatrical < -365 {
            cached_copy(&server, "movie", id, title, true).await;
        }
    }
    for (title, added, airs) in [
        ("Show added lately", 2, -900),
        ("Show added long ago", 60, -900),
        ("Show premiered lately", 60, -3),
        ("Show to come", 2, 20),
    ] {
        let (show, episodes) = show_airing(&server, title, &[airs, airs + 7]).await;
        add_watchlist(&server, "show", show).await;
        backdate_watchlist(&server, show, added).await;
        if airs <= 0 {
            cached_copy(&server, "episode", episodes[0], title, true).await;
        }
    }

    let mut want: BTreeSet<String> = cases
        .iter()
        .filter(|c| c.4)
        .map(|c| c.0.to_string())
        .collect();
    want.extend(set(&["Show added lately", "Show premiered lately"]));
    assert_eq!(titles(&watch_next(&server).await), want);
}

fn iso(days_from_now: i32) -> String {
    let d = time::OffsetDateTime::now_utc().date() + time::Duration::days(days_from_now.into());
    format!("{:04}-{:02}-{:02}", d.year(), u8::from(d.month()), d.day())
}

async fn backdate_watchlist(server: &TestServer, id: Uuid, days: i32) {
    sqlx::query(
        "UPDATE watchlist_items SET added_at = NOW() - make_interval(days => $2) WHERE media_id = $1",
    )
    .bind(id)
    .bind(days)
    .execute(&server.pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn upcoming_lists_what_followed_titles_release_next_in_date_order() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let (watched, episodes) = show_airing(&server, "Weekly", &[-7, 3, 10]).await;
    mark_watched(&server, episodes[0]).await;
    let (listed, _) = show_airing(&server, "Premiere", &[9]).await;
    add_watchlist(&server, "show", listed).await;

    let (ended, e) = show_airing(&server, "Ended", &[-7, 3]).await;
    mark_watched(&server, e[0]).await;
    exec(
        &server,
        "UPDATE tv_shows SET status = 'ended' WHERE id = $1",
        ended,
    )
    .await;
    let (_, e) = show_airing(&server, "Only In Stremio", &[-7, 3]).await;
    mark_watched(&server, e[0]).await;
    exec(&server, FROM_STREMIO, e[0]).await;
    show_airing(&server, "Not Followed", &[3]).await;
    let (_, e) = show_airing(&server, "Given Up On", &[-900, -800, 3]).await;
    mark_watched(&server, e[0]).await;
    exec(
        &server,
        "UPDATE tv_watch_states SET watched_at = NOW() - INTERVAL '200 days',
                updated_at = NOW() - INTERVAL '200 days' WHERE episode_id = $1",
        e[0],
    )
    .await;

    let film = create_movie(&server, "Film").await;
    add_watchlist(&server, "movie", film).await;
    exec(
        &server,
        "UPDATE movies SET release_date = CURRENT_DATE + 5 WHERE id = $1",
        film,
    )
    .await;
    let undated = create_movie(&server, "Undated Film").await;
    add_watchlist(&server, "movie", undated).await;

    let items = upcoming(&client).await;
    let got: Vec<Value> = items
        .iter()
        .map(|i| {
            json!([
                i["title"],
                i["media_type"],
                i["reason"],
                i["date"],
                i["link"]
            ])
        })
        .collect();
    let premiere = format!("/tv/episodes/{}", items[2]["id"].as_str().unwrap());
    assert_eq!(
        got,
        [
            json!([
                "Weekly",
                "tv",
                "watching",
                iso(3),
                format!("/tv/episodes/{}", episodes[1])
            ]),
            json!([
                "Film",
                "movie",
                "watchlist",
                iso(5),
                format!("/movies/{film}")
            ]),
            json!(["Premiere", "tv", "watchlist", iso(9), premiere]),
        ]
    );
    assert_eq!(items[0]["subtitle"], "S01E02 - Episode 2");
    assert_eq!(items[0]["show_id"], watched.to_string());

    client
        .post_json(
            "/api/v1/admin/up-next/dismiss",
            &json!({ "media_type": "episode", "media_id": episodes[1] }),
        )
        .await
        .assert_status(reqwest::StatusCode::NO_CONTENT);
    let left = Value::Array(upcoming(&client).await);
    assert_eq!(titles(&left), set(&["Film", "Premiere"]));
}

#[tokio::test]
async fn upcoming_is_per_profile_and_follows_the_kids_rule() {
    let server = TestServer::start_api_only().await;
    let kid = kids_client(&server, "kid@test.local").await;
    let client = server.admin_client();
    for (title, rating) in [("Cartoon", "G"), ("Horror", "R")] {
        let id = create_movie(&server, title).await;
        sqlx::query(
            "UPDATE movies SET release_date = CURRENT_DATE + 5, content_rating = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(rating)
        .execute(&server.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO watchlist_items (user_id, media_type, media_id)
             SELECT id, 'movie', $1 FROM users WHERE email = 'kid@test.local'",
        )
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
    }
    assert_eq!(
        titles(&Value::Array(upcoming(&kid).await)),
        set(&["Cartoon"])
    );
    assert!(upcoming(&client).await.is_empty());
    TestClient::new(&server.api_url)
        .get("/api/v1/admin/up-next/upcoming")
        .await
        .assert_status(reqwest::StatusCode::UNAUTHORIZED);
}

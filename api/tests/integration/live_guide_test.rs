//! What the redesigned guides read: programme art, the IPTV shelves, and follows.

use crate::common::*;
use kobbler_core::programme_title::key;
use kobbler_db::repositories::programme_art::{self, Tint, TitleMatch};
use kobbler_livetv::iptv::kind;
use reqwest::StatusCode;
use serde_json::{Value, json};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use uuid::Uuid;

const FOLLOWS: &str = "/api/v1/admin/livetv/follows";
const AIRINGS: &str = "/api/v1/admin/livetv/follows/airings";

async fn iptv_channel(server: &TestServer, name: &str) -> Uuid {
    sqlx::query_scalar(
        "INSERT INTO iptv_channels (name, normalized_name, enabled) VALUES ($1, lower($1), true) RETURNING id",
    )
    .bind(name)
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

/// Airs from `from` minutes from now, for half an hour.
async fn iptv_programme(server: &TestServer, channel: Uuid, title: &str, from: i64) {
    let start = OffsetDateTime::now_utc() + time::Duration::minutes(from);
    sqlx::query(
        "INSERT INTO iptv_epg (id, channel_id, title, start_time, stop_time, categories)
         VALUES ($1, $2, $3, $4, $5, '{}')",
    )
    .bind(Uuid::new_v4())
    .bind(channel)
    .bind(title)
    .bind(start)
    .bind(start + time::Duration::minutes(30))
    .execute(&server.pool)
    .await
    .unwrap();
}

async fn antenna_channel(server: &TestServer, name: &str, lcn: i32) -> Uuid {
    sqlx::query_scalar(
        "WITH t AS (
             INSERT INTO livetv_tuners (device_id, friendly_name, base_url, tuner_count)
             VALUES ('GUIDE01', 'Tuner', 'http://127.0.0.1:1', 4)
             ON CONFLICT (device_id) DO UPDATE SET friendly_name = 'Tuner' RETURNING id)
         INSERT INTO livetv_channels (tuner_id, lcn, scan_name, frequency, program_number, kind, enabled)
         SELECT id, $2, $1, 177500000, $2, 'tv', true FROM t RETURNING id",
    )
    .bind(name)
    .bind(lcn)
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

async fn antenna_programme(server: &TestServer, channel: Uuid, title: &str, from: i64) {
    let start = OffsetDateTime::now_utc() + time::Duration::minutes(from);
    sqlx::query(
        "INSERT INTO livetv_guide (id, channel_id, start_time, end_time, title)
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(Uuid::new_v4())
    .bind(channel)
    .bind(start)
    .bind(start + time::Duration::minutes(30))
    .bind(title)
    .execute(&server.pool)
    .await
    .unwrap();
}

/// A provider's name for a match starting `hours` from now.
fn event_name(sides: &str, hours: i64) -> String {
    let at = OffsetDateTime::now_utc() + time::Duration::hours(hours);
    let at = at.format(&Rfc3339).unwrap();
    let (date, clock) = (&at[..10], &at[11..16]);
    format!("NEXT | {sides} | Cup | {date} | {clock} (GMT) | 8K EXCLUSIVE | UK: SPORT PPV 1")
}

async fn known(server: &TestServer, title: &str, id: i32, popularity: f32, image: &str) {
    let found = TitleMatch {
        title_key: key(title),
        media_type: Some("tv"),
        tmdb_id: Some(id),
        title: Some(title.into()),
        popularity: Some(popularity),
    };
    programme_art::save_matches(&server.pool, &[found])
        .await
        .unwrap();
    programme_art::save_art(
        &server.pool,
        &key(title),
        Some(image),
        None,
        &["Drama".into()],
    )
    .await
    .unwrap();
}

fn titles(body: &Value, list: &str) -> Vec<String> {
    body[list]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["title"].as_str().unwrap().to_string())
        .collect()
}

#[tokio::test]
async fn both_guides_borrow_art_from_the_title_match() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let image = "https://img.example/ncis.jpg";
    known(&server, "NCIS", 4614, 200.0, image).await;
    let tint = Tint {
        hue: 210,
        saturation: 40,
    };
    programme_art::save_tint(&server.pool, image, Some(tint))
        .await
        .unwrap();
    let antenna = antenna_channel(&server, "Ten", 10).await;
    antenna_programme(&server, antenna, "NCIS", -5).await;
    antenna_programme(&server, antenna, "Local News", 25).await;
    let iptv = iptv_channel(&server, "UK| Drama").await;
    iptv_programme(&server, iptv, "N.C.I.S.", -5).await;

    let guide: Value = admin
        .get("/api/v1/admin/livetv/guide?stacked=true")
        .await
        .json();
    let entries = &guide["channels"][0]["entries"];
    let grid: Value = admin
        .get(&format!("/api/v1/admin/iptv/epg?channel_ids={iptv}"))
        .await
        .json();
    let programme = &grid["grid"][0]["programs"][0];
    for (from, genres) in [(&entries[0], "genres"), (programme, "categories")] {
        assert!(
            from["image_url"].as_str().unwrap().contains("ncis.jpg"),
            "{from}"
        );
        assert_eq!(from["tint"], json!({ "h": 210, "s": 40 }));
        assert_eq!(from["tmdb"], json!({ "media_type": "tv", "id": 4614 }));
        assert_eq!(from[genres], json!(["Drama"]));
    }
    assert_eq!(entries[1]["tint"], Value::Null);
    assert_eq!(entries[1]["tmdb"], Value::Null);
}

#[tokio::test]
async fn iptv_channels_are_shelved_by_what_they_are() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    for name in [
        "UK| BBC One",
        "##### UK SPORT #####",
        "24/7 THE SIMPSONS",
        "UK| 24/7 THE SIMPSONS",
        "24/7: OBSCURE SHOW",
    ] {
        iptv_channel(&server, name).await;
    }
    iptv_channel(&server, &event_name("Dessie vs. Burayu", 3)).await;
    iptv_channel(&server, &event_name("Burayu vs. Dessie", 3)).await;
    iptv_channel(&server, &event_name("Far vs. Away", 90)).await;
    assert_eq!(kind::refresh(&server.pool).await.unwrap(), 7);
    assert_eq!(kind::refresh(&server.pool).await.unwrap(), 0);
    known(
        &server,
        "The Simpsons",
        456,
        300.0,
        "https://img.example/simpsons.jpg",
    )
    .await;
    admin
        .post_json(FOLLOWS, &json!({ "term": "Dessie", "match": "contains" }))
        .await
        .assert_ok();

    for (query, total) in [
        ("", 7),
        ("?kind=empty", 1),
        ("?kind=always_on", 3),
        ("?kind=channel", 1),
    ] {
        let list: Value = admin
            .get(&format!("/api/v1/admin/iptv/channels{query}"))
            .await
            .json();
        assert_eq!(list["total"], total, "{query}");
    }
    let unknown = admin.get("/api/v1/admin/iptv/channels?kind=radio").await;
    assert_eq!(unknown.status, StatusCode::BAD_REQUEST);

    let events: Value = admin.get("/api/v1/admin/iptv/events").await.json();
    assert_eq!(titles(&events, "events").len(), 1, "{events}");
    let event = &events["events"][0];
    assert_eq!(event["channels"].as_array().unwrap().len(), 2);
    assert_eq!(event["competition"], "Cup");
    assert_eq!(event["live"], false);
    assert_eq!(event["followed"], true);

    let shows: Value = admin.get("/api/v1/admin/iptv/always-on").await.json();
    assert_eq!(titles(&shows, "items"), ["The Simpsons", "Obscure Show"]);
    assert_eq!(shows["items"][0]["channels"].as_array().unwrap().len(), 2);
    let found: Value = admin
        .get("/api/v1/admin/iptv/always-on?search=obscure")
        .await
        .json();
    assert_eq!(found["total"], 1);
}

#[tokio::test]
async fn follows_are_kept_per_person() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let viewer = create_user_client(&server, "viewer@example.com", "viewer").await;

    let bluey = json!({ "term": "Bluey", "match": "title" });
    let first: Value = admin.post_json(FOLLOWS, &bluey).await.json();
    let again: Value = admin
        .post_json(FOLLOWS, &json!({ "term": " bluey ", "match": "title" }))
        .await
        .json();
    assert_eq!(first["id"], again["id"]);
    assert_eq!(first["match"], "title");
    for bad in [
        json!({ "term": " ... ", "match": "title" }),
        json!({ "term": "x".repeat(201), "match": "title" }),
        json!({ "term": "Bluey", "match": "regex" }),
    ] {
        assert_eq!(
            admin.post_json(FOLLOWS, &bad).await.status,
            StatusCode::BAD_REQUEST
        );
    }

    let theirs: Value = viewer.get(FOLLOWS).await.json();
    assert_eq!(theirs["items"], json!([]));
    let path = format!("{FOLLOWS}/{}", first["id"].as_str().unwrap());
    assert_eq!(viewer.delete(&path).await.status, StatusCode::NOT_FOUND);
    assert_eq!(admin.delete(&path).await.status, StatusCode::NO_CONTENT);
    let left: Value = admin.get(FOLLOWS).await.json();
    assert_eq!(left["items"], json!([]));
    for path in [
        FOLLOWS,
        AIRINGS,
        "/api/v1/admin/iptv/events",
        "/api/v1/admin/iptv/always-on",
    ] {
        assert_eq!(
            server.api_client().get(path).await.status,
            StatusCode::UNAUTHORIZED,
            "{path}"
        );
    }
}

#[tokio::test]
async fn airings_find_the_best_showing_on_each_side() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let viewer = create_user_client(&server, "viewer@example.com", "viewer").await;
    let antenna = antenna_channel(&server, "Ten", 10).await;
    antenna_programme(&server, antenna, "NCIS", 60).await;
    antenna_programme(&server, antenna, "NCIS: Sydney", 0).await;
    let (one, two) = (
        iptv_channel(&server, "Sport 1").await,
        iptv_channel(&server, "Sport 2").await,
    );
    let admin_id = get_admin_user_id(&server).await;
    sqlx::query("INSERT INTO iptv_favourites (user_id, channel_id) VALUES ($1, $2)")
        .bind(admin_id)
        .bind(two)
        .execute(&server.pool)
        .await
        .unwrap();
    for channel in [one, two] {
        iptv_programme(&server, channel, "Live: Moto2 & Moto3", -5).await;
        iptv_programme(&server, channel, "Lost", 120).await;
    }
    iptv_channel(&server, "24/7 LOST").await;
    known(&server, "Lost", 4607, 90.0, "https://img.example/lost.jpg").await;
    iptv_channel(&server, &event_name("Lions vs. Bears", 3)).await;
    kind::refresh(&server.pool).await.unwrap();

    let follows = [
        ("NCIS", "title"),
        ("moto2", "contains"),
        ("moto3", "contains"),
        ("Lost", "title"),
        ("Bears", "contains"),
        ("Nowhere", "title"),
    ];
    for client in [&admin, &viewer] {
        for (term, mode) in follows {
            client
                .post_json(FOLLOWS, &json!({ "term": term, "match": mode }))
                .await
                .assert_ok();
        }
    }
    let list = |body: Value| -> Vec<(String, String, bool)> {
        body["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| {
                let text = |k: &str| a[k].as_str().unwrap().to_string();
                (text("source"), text("title"), a["live"].as_bool().unwrap())
            })
            .collect()
    };
    let want = [
        ("always_on", "Lost", true),
        ("iptv", "Live: Moto2 & Moto3", true),
        ("tuner", "NCIS", false),
        ("event", "Lions vs Bears", false),
    ];
    let want: Vec<(String, String, bool)> = want
        .iter()
        .map(|(s, t, l)| (s.to_string(), t.to_string(), *l))
        .collect();
    let mine: Value = admin.get(AIRINGS).await.json();
    let moto = &mine["items"][1];
    assert_eq!(mine["items"][3]["sides"], json!(["Lions", "Bears"]));
    assert_eq!(
        moto["channel"]["name"], "Sport 2",
        "a favourite channel wins"
    );
    assert_eq!(list(mine), want);

    let theirs = list(viewer.get(AIRINGS).await.json());
    assert_eq!(
        theirs,
        want.iter()
            .filter(|a| a.0 != "tuner")
            .cloned()
            .collect::<Vec<_>>()
    );
}

//! The channel list is filtered, counted and paged by the database, not after loading it all.

use crate::common::*;
use kobbler_core::runtime_config::RuntimeConfigUpdate;
use serde_json::Value;

#[tokio::test]
async fn channels_are_filtered_counted_and_paged() {
    let server = TestServer::start_api_only().await;
    sqlx::raw_sql(
        "INSERT INTO iptv_channels (name, normalized_name, language, category, enabled, display_order) VALUES
           ('Sport One', 'sport one', 'en', 'Sport', true, 2),
           ('Sport Two', 'sport two', 'fr', 'Sport', true, 1),
           ('News', 'news', NULL, 'News', true, 0),
           ('100% Films', '100 films', 'en', 'Films', false, 0);
         INSERT INTO iptv_providers (name, url, username, password) VALUES ('p', 'http://x', 'u', 'p');
         INSERT INTO iptv_sources (channel_id, provider_id, remote_stream_id)
           SELECT c.id, p.id, n FROM iptv_channels c, iptv_providers p, generate_series(1, 2) n
           WHERE c.name = 'Sport One'",
    )
    .execute(&server.pool)
    .await
    .unwrap();
    let client = server.admin_client();

    let list = |query: &'static str| {
        let client = &client;
        async move {
            let body: Value = client
                .get(&format!("/api/v1/admin/iptv/channels?{query}"))
                .await
                .json();
            let names: Vec<String> = body["items"]
                .as_array()
                .unwrap()
                .iter()
                .map(|c| c["name"].as_str().unwrap().to_string())
                .collect();
            (names.join(", "), body["total"].as_i64().unwrap(), body)
        }
    };

    only_languages(&server, &[]).await;
    for (query, names, total) in [
        ("", "100% Films, News, Sport Two, Sport One", 4),
        ("limit=2&offset=1", "News, Sport Two", 4),
        ("offset=9", "", 4),
        ("category=Sport", "Sport Two, Sport One", 2),
        ("enabled=true&limit=1", "News", 3),
        ("enabled=false", "100% Films", 1),
        ("search=SPORT", "Sport Two, Sport One", 2),
        ("search=0%25", "100% Films", 1),
        ("search=sport&category=News", "", 0),
    ] {
        let got = list(query).await;
        assert_eq!((got.0.as_str(), got.1), (names, total), "{query}");
    }
    assert_eq!(
        list("category=Sport").await.2["items"][1]["source_count"],
        2
    );

    only_languages(&server, &["en"]).await;
    for (query, names) in [
        ("", "100% Films, News, Sport One"),
        ("search=sport", "Sport One"),
        ("language=all&category=Sport", "Sport Two, Sport One"),
    ] {
        assert_eq!(list(query).await.0, names, "{query}");
    }
}

#[tokio::test]
async fn a_group_lists_exactly_the_channels_it_counts() {
    let server = TestServer::start_api_only().await;
    sqlx::raw_sql(
        "INSERT INTO iptv_channels (name, normalized_name, language, category, enabled) VALUES
           ('Sky Sports', 'sky sports', 'en', 'sports', true),
           ('Cricket', 'cricket', NULL, 'cricket', true),
           ('Canal Foot', 'canal foot', 'fr', 'football', true),
           ('Off Air', 'off air', 'en', 'sports', false),
           ('Friends', 'friends', 'en', '24/7', true),
           ('Loose', 'loose', 'en', 'Odd one', true)",
    )
    .execute(&server.pool)
    .await
    .unwrap();
    let client = server.admin_client();

    for (languages, query, slug, expected) in [
        (&["en"][..], "", "sports", "Cricket, Sky Sports"),
        (&["en"], "&search=s", "sports", "Sky Sports"),
        (
            &["en"],
            "&language=all",
            "sports",
            "Canal Foot, Cricket, Sky Sports",
        ),
        (&[], "", "sports", "Canal Foot, Cricket, Sky Sports"),
        (&["en"], "", "24-7", "Friends"),
        (&["en"], "", "music", ""),
        (&["en"], "", "Odd%20one", "Loose"),
    ] {
        only_languages(&server, languages).await;
        let body: Value = client
            .get(&format!(
                "/api/v1/admin/iptv/channels?enabled=true&category={slug}{query}"
            ))
            .await
            .json();
        let names: Vec<&str> = body["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["name"].as_str().unwrap())
            .collect();
        assert_eq!(names.join(", "), expected, "{slug}{query}");
        if query.contains("search") || slug.contains("Odd") {
            continue;
        }
        let groups: Value = client
            .get(&format!(
                "/api/v1/admin/iptv/groups?{}",
                query.trim_start_matches('&')
            ))
            .await
            .json();
        let group = groups
            .as_array()
            .unwrap()
            .iter()
            .find(|g| g["slug"] == slug)
            .unwrap();
        assert_eq!(group["channel_count"], names.len(), "{slug}{query}");
    }
}

async fn only_languages(server: &TestServer, languages: &[&str]) {
    server
        .runtime_config
        .update(RuntimeConfigUpdate {
            iptv_language_filter: Some(languages.iter().map(|l| l.to_string()).collect()),
            ..Default::default()
        })
        .await
        .unwrap();
}

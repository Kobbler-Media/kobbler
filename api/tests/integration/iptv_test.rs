use crate::common::iptv_rig::{Source, add_source, iptv_channel};
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

// =============================================================================
// Provider CRUD
// =============================================================================

#[tokio::test]
async fn test_iptv_provider_crud() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Create (returns 201 CREATED)
    let resp = client
        .post_json(
            "/api/v1/admin/iptv/providers",
            &json!({
                "name": "Test Provider",
                "url": "http://example.com:8080",
                "username": "user1",
                "password": "pass1"
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let body: Value = resp.json();
    let provider_id = body["id"].as_str().unwrap().to_string();

    // List
    let resp = client.get("/api/v1/admin/iptv/providers").await;
    resp.assert_ok();
    let providers: Vec<Value> = resp.json();
    assert!(!providers.is_empty());

    // Get
    let resp = client
        .get(&format!("/api/v1/admin/iptv/providers/{provider_id}"))
        .await;
    resp.assert_ok();
    let provider: Value = resp.json();
    assert_eq!(provider["name"], "Test Provider");

    // Update (returns 204)
    let resp = client
        .patch_json(
            &format!("/api/v1/admin/iptv/providers/{provider_id}"),
            &json!({ "name": "Updated Provider" }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // Verify update
    let resp = client
        .get(&format!("/api/v1/admin/iptv/providers/{provider_id}"))
        .await;
    resp.assert_ok();
    let provider: Value = resp.json();
    assert_eq!(provider["name"], "Updated Provider");

    // Delete
    let resp = client
        .delete(&format!("/api/v1/admin/iptv/providers/{provider_id}"))
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);
}

// =============================================================================
// Groups
// =============================================================================

#[tokio::test]
async fn test_iptv_groups_list() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/admin/iptv/groups").await;
    resp.assert_ok();
    let groups: Vec<Value> = resp.json();
    // Should have pre-seeded groups
    assert!(groups.len() >= 7, "expected at least 7 pre-seeded groups");
}

// =============================================================================
// Channels (empty state)
// =============================================================================

#[tokio::test]
async fn test_iptv_channels_empty() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/admin/iptv/channels").await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["total"], 0);
}

// =============================================================================
// Favourites
// =============================================================================

#[tokio::test]
async fn test_iptv_favourites_empty() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/admin/iptv/favourites").await;
    resp.assert_ok();
    let favs: Vec<Value> = resp.json();
    assert!(favs.is_empty());
}

// =============================================================================
// Watch History (empty state)
// =============================================================================

#[tokio::test]
async fn test_iptv_history_empty() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/admin/iptv/history").await;
    resp.assert_ok();
    let history: Vec<Value> = resp.json();
    assert!(history.is_empty());
}

// =============================================================================
// Recordings
// =============================================================================

#[tokio::test]
async fn test_iptv_recordings_empty() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/admin/iptv/recordings").await;
    resp.assert_ok();
    let recordings: Vec<Value> = resp.json();
    assert!(recordings.is_empty());
}

// =============================================================================
// Unmatched Sources (empty state)
// =============================================================================

#[tokio::test]
async fn test_iptv_unmatched_empty() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/admin/iptv/unmatched").await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["total"], 0);
}

// =============================================================================
// Normalization unit tests
// =============================================================================

#[test]
fn test_normalize_stream_name() {
    use kobbler_livetv::iptv::normalization::normalize_stream_name;

    let result = normalize_stream_name("UK: BBC ONE (FHD)");
    assert_eq!(result.normalized_name, "bbc one");
    assert_eq!(result.quality, "fhd");
    assert_eq!(result.country.as_deref(), Some("GB"));
    assert_eq!(result.language.as_deref(), Some("en"));

    let result = normalize_stream_name("ESPN HD");
    assert_eq!(result.normalized_name, "espn");
    assert_eq!(result.quality, "hd");

    let result = normalize_stream_name("FR: Canal+ 4K");
    assert_eq!(result.normalized_name, "canal plus");
    assert_eq!(result.quality, "4k");
    assert_eq!(result.country.as_deref(), Some("FR"));
    assert_eq!(result.language.as_deref(), Some("fr"));
}

// =============================================================================
// Quality priority
// =============================================================================

#[test]
fn test_quality_priority() {
    use kobbler_livetv::iptv::quality::compute_priority;

    assert!(compute_priority("4k") < compute_priority("fhd"));
    assert!(compute_priority("fhd") < compute_priority("hd"));
    assert!(compute_priority("hd") < compute_priority("sd"));
}

// =============================================================================
// Settings
// =============================================================================

#[tokio::test]
async fn test_iptv_settings_fresh_db() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // GET on fresh DB should return sensible defaults (no crash)
    let resp = client.get("/api/v1/admin/iptv/settings").await;
    resp.assert_ok();
    let settings: Value = resp.json();
    // Should have runtime config defaults even with no iptv_config row
    assert!(settings["auto_create_channels"].is_boolean());

    // PATCH settings — creates the singleton iptv_config row
    let resp = client
        .patch_json(
            "/api/v1/admin/iptv/settings",
            &json!({
                "default_format": "ts",
                "recording_path": "/tmp/recordings",
                "epg_update_interval_secs": 3600,
                "auto_create_channels": true
            }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // GET again — should reflect the updated values
    let resp = client.get("/api/v1/admin/iptv/settings").await;
    resp.assert_ok();
    let settings: Value = resp.json();
    assert_eq!(settings["default_format"], "ts");
    assert_eq!(settings["recording_path"], "/tmp/recordings");
    assert_eq!(settings["epg_update_interval_secs"], 3600);

    // PATCH again with partial update — should COALESCE
    let resp = client
        .patch_json(
            "/api/v1/admin/iptv/settings",
            &json!({ "recording_path": "/mnt/recordings" }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    let resp = client.get("/api/v1/admin/iptv/settings").await;
    resp.assert_ok();
    let settings: Value = resp.json();
    assert_eq!(settings["default_format"], "ts"); // unchanged
    assert_eq!(settings["recording_path"], "/mnt/recordings"); // updated
}

// =============================================================================
// Auth required
// =============================================================================

#[tokio::test]
async fn test_iptv_requires_auth() {
    let server = TestServer::start_api_only().await;
    let client = TestClient::new(&server.api_url);

    let resp = client.get("/api/v1/admin/iptv/providers").await;
    resp.assert_status(StatusCode::UNAUTHORIZED);

    let resp = client.get("/api/v1/admin/iptv/channels").await;
    resp.assert_status(StatusCode::UNAUTHORIZED);

    let resp = client.get("/api/v1/admin/iptv/groups").await;
    resp.assert_status(StatusCode::UNAUTHORIZED);
}

// =============================================================================
// Orphaned channel cleanup on provider deletion
// =============================================================================

#[tokio::test]
async fn test_delete_provider_cleans_orphaned_channels() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Create two providers
    let resp = client
        .post_json(
            "/api/v1/admin/iptv/providers",
            &json!({
                "name": "Provider A",
                "url": "http://a.example.com",
                "username": "u",
                "password": "p"
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let provider_a_id: String = resp.json::<Value>()["id"].as_str().unwrap().to_string();

    let resp = client
        .post_json(
            "/api/v1/admin/iptv/providers",
            &json!({
                "name": "Provider B",
                "url": "http://b.example.com",
                "username": "u",
                "password": "p"
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let provider_b_id: String = resp.json::<Value>()["id"].as_str().unwrap().to_string();

    // Insert channels and sources directly
    let chan_only_a = uuid::Uuid::new_v4();
    let chan_shared = uuid::Uuid::new_v4();

    sqlx::query(
        "INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, $2, $3, true), ($4, $5, $6, true)",
    )
    .bind(chan_only_a)
    .bind("Channel Only A")
    .bind("channel only a")
    .bind(chan_shared)
    .bind("Channel Shared")
    .bind("channel shared")
    .execute(&server.pool)
    .await
    .unwrap();

    let pa: uuid::Uuid = provider_a_id.parse().unwrap();
    let pb: uuid::Uuid = provider_b_id.parse().unwrap();

    // chan_only_a: source only from provider A
    sqlx::query(
        "INSERT INTO iptv_sources (id, channel_id, provider_id, remote_stream_id, stream_type) VALUES ($1, $2, $3, 1, 'live')",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(chan_only_a)
    .bind(pa)
    .execute(&server.pool)
    .await
    .unwrap();

    // chan_shared: sources from both providers
    sqlx::query(
        "INSERT INTO iptv_sources (id, channel_id, provider_id, remote_stream_id, stream_type) VALUES ($1, $2, $3, 2, 'live'), ($4, $5, $6, 3, 'live')",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(chan_shared)
    .bind(pa)
    .bind(uuid::Uuid::new_v4())
    .bind(chan_shared)
    .bind(pb)
    .execute(&server.pool)
    .await
    .unwrap();

    // Delete provider A
    let resp = client
        .delete(&format!("/api/v1/admin/iptv/providers/{provider_a_id}"))
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // chan_only_a should be deleted (orphaned — no remaining sources)
    let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM iptv_channels WHERE id = $1")
        .bind(chan_only_a)
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(count.0, 0, "orphaned channel should be deleted");

    // chan_shared should still exist (has source from provider B)
    let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM iptv_channels WHERE id = $1")
        .bind(chan_shared)
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(count.0, 1, "shared channel should survive");
}

// =============================================================================
// EPG grid with channel_ids filter
// =============================================================================

#[tokio::test]
async fn test_iptv_epg_grid_with_channel_ids() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let ch1 = uuid::Uuid::new_v4();
    let ch2 = uuid::Uuid::new_v4();
    let ch3 = uuid::Uuid::new_v4();

    // Insert 3 channels
    sqlx::query(
        "INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, $2, $3, true), ($4, $5, $6, true), ($7, $8, $9, true)",
    )
    .bind(ch1).bind("Channel Alpha").bind("channel alpha")
    .bind(ch2).bind("Channel Beta").bind("channel beta")
    .bind(ch3).bind("Channel Gamma").bind("channel gamma")
    .execute(&server.pool)
    .await
    .unwrap();

    let now = time::OffsetDateTime::now_utc();
    let later = now + time::Duration::hours(1);

    // Insert EPG entries for each channel
    sqlx::query(
        "INSERT INTO iptv_epg (id, channel_id, title, start_time, stop_time, categories) VALUES ($1, $2, $3, $4, $5, '{}'::text[]), ($6, $7, $8, $9, $10, '{}'::text[]), ($11, $12, $13, $14, $15, '{}'::text[])",
    )
    .bind(uuid::Uuid::new_v4()).bind(ch1).bind("Show A").bind(now).bind(later)
    .bind(uuid::Uuid::new_v4()).bind(ch2).bind("Show B").bind(now).bind(later)
    .bind(uuid::Uuid::new_v4()).bind(ch3).bind("Show C").bind(now).bind(later)
    .execute(&server.pool)
    .await
    .unwrap();

    // Request EPG grid for only 2 of 3 channels
    let resp = client
        .get(&format!(
            "/api/v1/admin/iptv/epg?channel_ids={},{}",
            ch1, ch2
        ))
        .await;
    resp.assert_ok();
    let body: Value = resp.json();

    let grid = body["grid"].as_array().unwrap();
    assert_eq!(grid.len(), 2, "should only contain 2 requested channels");

    let grid_channel_ids: Vec<&str> = grid
        .iter()
        .map(|entry| entry["channel"]["id"].as_str().unwrap())
        .collect();
    assert!(grid_channel_ids.contains(&ch1.to_string().as_str()));
    assert!(grid_channel_ids.contains(&ch2.to_string().as_str()));
    assert!(!grid_channel_ids.contains(&ch3.to_string().as_str()));

    // Response should have from and to fields (serialized as time values)
    assert!(!body["from"].is_null(), "response should have 'from' field");
    assert!(!body["to"].is_null(), "response should have 'to' field");
}

// =============================================================================
// EPG grid default limit (empty DB)
// =============================================================================

#[tokio::test]
async fn test_iptv_epg_grid_default_limit() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Call EPG with no channel_ids on empty DB — should not crash
    let resp = client.get("/api/v1/admin/iptv/epg").await;
    resp.assert_ok();
    let body: Value = resp.json();
    let grid = body["grid"].as_array().unwrap();
    assert!(grid.is_empty(), "empty DB should return empty grid");
}

// =============================================================================
// Now and next
// =============================================================================

#[tokio::test]
async fn epg_now_gives_the_chosen_channels_in_order_with_what_is_on_and_next() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let provider = wiremock::MockServer::start().await;
    let playing = iptv_channel(&server, &provider, &[]).await;
    add_source(
        &server,
        playing,
        &provider.uri(),
        Source {
            metadata: Some(json!({ "tv_archive": "1", "tv_archive_duration": "3" })),
            ..Default::default()
        },
    )
    .await;
    let [unlisted, upcoming, unasked] = [(); 3].map(|()| uuid::Uuid::new_v4());
    for (id, name) in [
        (unlisted, "Unlisted"),
        (upcoming, "Upcoming"),
        (unasked, "Unasked"),
    ] {
        sqlx::query("INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, $2, $2, true)")
            .bind(id)
            .bind(name)
            .execute(&server.pool)
            .await
            .unwrap();
    }
    let now = time::OffsetDateTime::now_utc();
    let at = |minutes: i64| now + time::Duration::minutes(minutes);
    for (channel, title, start, stop) in [
        (playing, "Over", -90, -30),
        (playing, "On now", -30, 30),
        (playing, "Up next", 30, 60),
        (playing, "Later", 60, 90),
        (upcoming, "Tonight", 300, 360),
        (unasked, "Elsewhere", -30, 30),
    ] {
        let id = uuid::Uuid::new_v4();
        insert_epg(&server.pool, id, channel, title, at(start), at(stop)).await;
    }

    let unknown = uuid::Uuid::new_v4();
    let body: Value = client
        .get(&format!(
            "/api/v1/admin/iptv/epg/now?channel_ids={upcoming},{unknown},{playing},{unlisted},{playing}"
        ))
        .await
        .assert_ok()
        .json();
    let items = body["items"].as_array().unwrap();
    let ids: Vec<&str> = items
        .iter()
        .map(|i| i["channel"]["id"].as_str().unwrap())
        .collect();
    assert_eq!(
        ids,
        [upcoming, playing, unlisted].map(|id| id.to_string()),
        "asked-for order, each once, the unknown one left out"
    );
    for (item, current, next, sources, catchup_days) in [
        (&items[0], json!(null), json!("Tonight"), 0, json!(null)),
        (&items[1], json!("On now"), json!("Up next"), 2, json!(3)),
        (&items[2], json!(null), json!(null), 0, json!(null)),
    ] {
        assert_eq!(item["current_program"]["title"], current, "{item}");
        assert_eq!(item["next_program"]["title"], next, "{item}");
        let channel = &item["channel"];
        assert_eq!(channel["source_count"], sources, "{item}");
        assert_eq!(channel["has_catchup"], !catchup_days.is_null(), "{item}");
        assert_eq!(channel["catchup_days"], catchup_days, "{item}");
    }
    let keys = |v: &Value| v.as_object().unwrap().keys().cloned().collect::<Vec<_>>();
    assert_eq!(
        keys(&items[1]["next_program"]),
        keys(&items[1]["current_program"])
    );

    let everything: Value = client.get("/api/v1/admin/iptv/epg/now").await.json();
    assert_eq!(everything["items"].as_array().unwrap().len(), 4);
    let nothing: Value = client
        .get("/api/v1/admin/iptv/epg/now?channel_ids=")
        .await
        .json();
    assert_eq!(nothing, json!({ "items": [] }));
}

// =============================================================================
// Favourites EPG endpoint
// =============================================================================

#[tokio::test]
async fn test_iptv_epg_favourites() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let ch = uuid::Uuid::new_v4();

    // Insert a channel
    sqlx::query(
        "INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, $2, $3, true)",
    )
    .bind(ch)
    .bind("Fav Channel")
    .bind("fav channel")
    .execute(&server.pool)
    .await
    .unwrap();

    // Get admin user ID and add channel as favourite
    let user_id: (uuid::Uuid,) = sqlx::query_as("SELECT id FROM users LIMIT 1")
        .fetch_one(&server.pool)
        .await
        .unwrap();

    sqlx::query(
        "INSERT INTO iptv_favourites (user_id, channel_id, display_order) VALUES ($1, $2, 0)",
    )
    .bind(user_id.0)
    .bind(ch)
    .execute(&server.pool)
    .await
    .unwrap();

    // Insert EPG entries for the channel
    let now = time::OffsetDateTime::now_utc();
    let later = now + time::Duration::hours(1);

    sqlx::query(
        "INSERT INTO iptv_epg (id, channel_id, title, start_time, stop_time, categories) VALUES ($1, $2, $3, $4, $5, '{}'::text[])",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(ch)
    .bind("Favourite Show")
    .bind(now)
    .bind(later)
    .execute(&server.pool)
    .await
    .unwrap();

    // Call favourites EPG
    let resp = client.get("/api/v1/admin/iptv/epg/favourites").await;
    resp.assert_ok();
    let body: Value = resp.json();

    let grid = body["grid"].as_array().unwrap();
    assert_eq!(grid.len(), 1, "should contain the favourite channel");
    assert_eq!(grid[0]["channel"]["id"].as_str().unwrap(), ch.to_string());
    assert_eq!(grid[0]["channel"]["name"], "Fav Channel");

    // has_catchup field should be present on channel
    assert!(
        grid[0]["channel"]["has_catchup"].is_boolean(),
        "channel should have has_catchup field"
    );

    // Programs should be present
    let programs = grid[0]["programs"].as_array().unwrap();
    assert!(!programs.is_empty(), "should have EPG programs");
}

// =============================================================================
// Group favourites CRUD
// =============================================================================

#[tokio::test]
async fn test_iptv_group_favourites_crud() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Get groups list (should have pre-seeded groups)
    let resp = client.get("/api/v1/admin/iptv/groups").await;
    resp.assert_ok();
    let groups: Vec<Value> = resp.json();
    assert!(!groups.is_empty(), "should have pre-seeded groups");

    let group_id = groups[0]["id"].as_str().unwrap();

    // Add group as favourite
    let resp = client
        .post(&format!("/api/v1/admin/iptv/favourites/groups/{group_id}"))
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // List favourite groups — should contain the group
    let resp = client.get("/api/v1/admin/iptv/favourites/groups").await;
    resp.assert_ok();
    let fav_groups: Vec<Value> = resp.json();
    let fav_ids: Vec<&str> = fav_groups.iter().filter_map(|v| v.as_str()).collect();
    assert!(
        fav_ids.contains(&group_id),
        "favourite groups should contain the added group"
    );

    // Remove group favourite
    let resp = client
        .delete(&format!("/api/v1/admin/iptv/favourites/groups/{group_id}"))
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // List favourite groups — should be empty
    let resp = client.get("/api/v1/admin/iptv/favourites/groups").await;
    resp.assert_ok();
    let fav_groups: Vec<Value> = resp.json();
    assert!(
        fav_groups.is_empty(),
        "favourite groups should be empty after removal"
    );
}

// =============================================================================
// Merge channels
// =============================================================================

#[tokio::test]
async fn test_iptv_merge_channels() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Create a provider first
    let resp = client
        .post_json(
            "/api/v1/admin/iptv/providers",
            &json!({
                "name": "Merge Test Provider",
                "url": "http://merge.example.com",
                "username": "u",
                "password": "p"
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let provider_id: uuid::Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();

    let source_ch = uuid::Uuid::new_v4();
    let target_ch = uuid::Uuid::new_v4();

    // Insert 2 channels
    sqlx::query(
        "INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, $2, $3, true), ($4, $5, $6, true)",
    )
    .bind(source_ch).bind("Source Channel").bind("source channel")
    .bind(target_ch).bind("Target Channel").bind("target channel")
    .execute(&server.pool)
    .await
    .unwrap();

    // Insert sources for both channels
    sqlx::query(
        "INSERT INTO iptv_sources (id, channel_id, provider_id, remote_stream_id, stream_type) VALUES ($1, $2, $3, 100, 'live'), ($4, $5, $6, 200, 'live')",
    )
    .bind(uuid::Uuid::new_v4()).bind(source_ch).bind(provider_id)
    .bind(uuid::Uuid::new_v4()).bind(target_ch).bind(provider_id)
    .execute(&server.pool)
    .await
    .unwrap();

    // Merge source into target
    let resp = client
        .post_json(
            "/api/v1/admin/iptv/channels/merge",
            &json!({
                "source_id": source_ch,
                "target_id": target_ch
            }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // Source channel should be deleted
    let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM iptv_channels WHERE id = $1")
        .bind(source_ch)
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(count.0, 0, "source channel should be deleted after merge");

    // Target channel should still exist
    let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM iptv_channels WHERE id = $1")
        .bind(target_ch)
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(count.0, 1, "target channel should still exist after merge");

    // All sources should now belong to target channel
    let source_count: (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM iptv_sources WHERE channel_id = $1")
            .bind(target_ch)
            .fetch_one(&server.pool)
            .await
            .unwrap();
    assert_eq!(
        source_count.0, 2,
        "target channel should have all sources after merge"
    );
}

// =============================================================================
// Settings with epg_retention_days
// =============================================================================

#[tokio::test]
async fn test_iptv_settings_epg_retention() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // PATCH settings with epg_retention_days
    let resp = client
        .patch_json(
            "/api/v1/admin/iptv/settings",
            &json!({ "epg_retention_days": 14 }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // GET settings and verify
    let resp = client.get("/api/v1/admin/iptv/settings").await;
    resp.assert_ok();
    let settings: Value = resp.json();
    assert_eq!(
        settings["epg_retention_days"], 14,
        "epg_retention_days should be 14"
    );
}

// =============================================================================
// Provider name on sources
// =============================================================================

#[tokio::test]
async fn test_iptv_source_provider_name() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Create a provider
    let resp = client
        .post_json(
            "/api/v1/admin/iptv/providers",
            &json!({
                "name": "Source Test Provider",
                "url": "http://source.example.com",
                "username": "u",
                "password": "p"
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let provider_id: uuid::Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();

    let ch = uuid::Uuid::new_v4();

    // Insert channel and source
    sqlx::query(
        "INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, $2, $3, true)",
    )
    .bind(ch)
    .bind("Provider Name Test Channel")
    .bind("provider name test channel")
    .execute(&server.pool)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO iptv_sources (id, channel_id, provider_id, remote_stream_id, stream_type) VALUES ($1, $2, $3, 42, 'live')",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(ch)
    .bind(provider_id)
    .execute(&server.pool)
    .await
    .unwrap();

    // Get channel sources
    let resp = client
        .get(&format!("/api/v1/admin/iptv/channels/{ch}/sources"))
        .await;
    resp.assert_ok();
    let sources: Vec<Value> = resp.json();
    assert_eq!(sources.len(), 1);
    assert_eq!(
        sources[0]["provider_name"], "Source Test Provider",
        "source should include provider_name"
    );
}

// =============================================================================
// derive_category unit tests
// =============================================================================

#[test]
fn test_derive_category() {
    use kobbler_livetv::iptv::matching::derive_category;

    // 24/7 prefix
    assert_eq!(derive_category("24/7: SEINFELD", None), Some("24/7".into()));

    // RAW marker → vod
    assert_eq!(derive_category("UK: BBC ONE ᴿᴬᵂ", None), Some("vod".into()));

    // PPV prefix
    assert_eq!(derive_category("PPV: UFC 300", None), Some("ppv".into()));

    // Remote category mapping: sports
    assert_eq!(
        derive_category("Sky Sports F1", Some("UK Sports")),
        Some("sports".into())
    );

    // No match with no remote category
    assert_eq!(derive_category("Random Channel", None), None);
}

// =============================================================================
// Recording path config is used by repo function
// =============================================================================

#[tokio::test]
async fn test_recording_path_used_from_config() {
    use kobbler_db::repositories::iptv_recordings;

    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    // Before any config exists, recording path should be None
    let path = iptv_recordings::get_recording_path(&server.pool)
        .await
        .unwrap();
    assert_eq!(path, None, "no config row yet — should be None");

    // Set recording_path via settings API
    let resp = client
        .patch_json(
            "/api/v1/admin/iptv/settings",
            &json!({ "recording_path": "/mnt/media/recordings" }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    // Now the repo function should return the configured path
    let path = iptv_recordings::get_recording_path(&server.pool)
        .await
        .unwrap();
    assert_eq!(
        path.as_deref(),
        Some("/mnt/media/recordings"),
        "recording path should come from iptv_config"
    );

    // Update to a different path
    let resp = client
        .patch_json(
            "/api/v1/admin/iptv/settings",
            &json!({ "recording_path": "/data/iptv/recorded" }),
        )
        .await;
    resp.assert_status(StatusCode::NO_CONTENT);

    let path = iptv_recordings::get_recording_path(&server.pool)
        .await
        .unwrap();
    assert_eq!(
        path.as_deref(),
        Some("/data/iptv/recorded"),
        "recording path should update"
    );
}

// =============================================================================
// HLS proxy
// =============================================================================

/// An upstream HLS channel: a live playlist of relative segment names, and the segments.
async fn hls_upstream() -> String {
    use axum::{Router, extract::Path, routing::get};
    let app = Router::new()
        .route(
            "/live/u/p/42.m3u8",
            get(|| async {
                "#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:7\n\
                 #EXTINF:4.0,\nseg0.ts\n#EXTINF:4.0,\nseg1.ts\n#EXTINF:4.0,\nseg2.ts\n"
            }),
        )
        .route(
            "/live/u/p/{name}",
            get(|Path(name): Path<String>| async move { format!("bytes of {name}") }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    url
}

#[tokio::test]
async fn test_iptv_proxied_playlist_segments_resolve() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();
    let upstream = hls_upstream().await;

    let resp = client
        .post_json(
            "/api/v1/admin/iptv/providers",
            &json!({ "name": "HLS Provider", "url": upstream, "username": "u", "password": "p" }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let provider_id: uuid::Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    let ch = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, 'HLS', 'hls', true)",
    )
    .bind(ch)
    .execute(&server.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO iptv_sources (id, channel_id, provider_id, remote_stream_id, stream_type) VALUES ($1, $2, $3, 42, 'live')",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(ch)
    .bind(provider_id)
    .execute(&server.pool)
    .await
    .unwrap();

    let playlist = client
        .get(&format!("/api/v1/admin/iptv/channels/{ch}/play"))
        .await;
    playlist.assert_ok();
    let uris: Vec<String> = playlist
        .text()
        .lines()
        .filter(|l| !l.starts_with('#') && !l.trim().is_empty())
        .map(str::to_string)
        .collect();
    assert_eq!(uris.len(), 3, "{}", playlist.text());
    for (i, uri) in uris.iter().enumerate() {
        let segment = client.get(uri).await;
        segment.assert_ok();
        assert_eq!(segment.text(), format!("bytes of seg{i}.ts"), "{uri}");
    }
}

// =============================================================================
// EPG search reindex pages through the guide
// =============================================================================

#[tokio::test]
async fn test_iptv_epg_reindex_pages_through_live_entries() {
    let server = TestServer::start_api_only().await;
    let channel = uuid::Uuid::new_v4();
    sqlx::query("INSERT INTO iptv_channels (id, name, normalized_name, enabled) VALUES ($1, 'Paged', 'paged', true)")
        .bind(channel)
        .execute(&server.pool)
        .await
        .unwrap();

    let now = time::OffsetDateTime::now_utc();
    let mut live = std::collections::BTreeSet::new();
    for i in 0..5i64 {
        let id = uuid::Uuid::new_v4();
        live.insert(id.to_string());
        insert_epg(
            &server.pool,
            id,
            channel,
            &format!("Show {i}"),
            now + time::Duration::hours(i),
            now + time::Duration::hours(i + 1),
        )
        .await;
    }
    insert_epg(
        &server.pool,
        uuid::Uuid::new_v4(),
        channel,
        "",
        now - time::Duration::minutes(30),
        now + time::Duration::hours(1),
    )
    .await;
    insert_epg(
        &server.pool,
        uuid::Uuid::new_v4(),
        channel,
        "Long gone",
        now - time::Duration::hours(4),
        now - time::Duration::hours(3),
    )
    .await;

    let mut seen = Vec::new();
    let mut after = None;
    loop {
        let page = kobbler_search::search::fetch_iptv_epg_docs_page(&server.pool, after, 2)
            .await
            .unwrap();
        assert!(page.len() <= 2, "page exceeded its limit: {}", page.len());
        let Some(last) = page.last() else { break };
        after = Some(last.id.parse().unwrap());
        seen.extend(page.into_iter().map(|d| d.id));
    }
    assert_eq!(
        seen.len(),
        live.len(),
        "every live entry exactly once: {seen:?}"
    );
    assert_eq!(
        seen.into_iter().collect::<std::collections::BTreeSet<_>>(),
        live
    );

    let indexed = kobbler_search::search::reindex_iptv_epg(
        &kobbler_search::search::SqlFallbackBackend::new(),
        &server.pool,
    )
    .await
    .unwrap();
    assert_eq!(indexed, 5);
}

async fn insert_epg(
    pool: &sqlx::PgPool,
    id: uuid::Uuid,
    channel: uuid::Uuid,
    title: &str,
    start: time::OffsetDateTime,
    stop: time::OffsetDateTime,
) {
    sqlx::query("INSERT INTO iptv_epg (id, channel_id, title, start_time, stop_time, categories) VALUES ($1, $2, $3, $4, $5, '{}'::text[])")
        .bind(id)
        .bind(channel)
        .bind(title)
        .bind(start)
        .bind(stop)
        .execute(pool)
        .await
        .unwrap();
}

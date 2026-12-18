//! PATCH/PUT bodies tell "leave it" (field absent) from "clear it" (explicit null).

use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use tempfile::TempDir;

#[tokio::test]
async fn media_root_naming_template_clears_on_null() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let dir = TempDir::new().unwrap();
    let resp = admin
        .post_json(
            "/api/v1/admin/media-roots",
            &json!({
                "path": dir.path().to_string_lossy(),
                "name": "Books",
                "media_type": "book",
                "naming_template": "{author}/{title}",
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let url = format!(
        "/api/v1/admin/media-roots/{}",
        resp.json::<Value>()["id"].as_str().unwrap()
    );

    let kept: Value = admin
        .put_json(&url, &json!({"name": "Renamed"}))
        .await
        .json();
    assert_eq!(kept["naming_template"], "{author}/{title}");

    let cleared: Value = admin
        .put_json(&url, &json!({"naming_template": null}))
        .await
        .json();
    assert_eq!(cleared["naming_template"], Value::Null);
}

#[tokio::test]
async fn kobo_store_url_null_or_blank_goes_back_to_kobo() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let store_url = || async {
        admin.get("/api/v1/admin/config").await.json::<Value>()["kobo_storeapi_base_url"].clone()
    };

    for clear in [json!(null), json!("  ")] {
        admin
            .patch_json(
                "/api/v1/admin/config",
                &json!({"kobo_storeapi_base_url": "https://store.example.test"}),
            )
            .await
            .assert_ok();
        admin
            .patch_json("/api/v1/admin/config", &json!({"activity_limit": 50}))
            .await
            .assert_ok();
        assert_eq!(store_url().await, "https://store.example.test");

        admin
            .patch_json(
                "/api/v1/admin/config",
                &json!({"kobo_storeapi_base_url": clear}),
            )
            .await
            .assert_ok();
        assert_eq!(store_url().await, "https://storeapi.kobo.com");
    }
}

#[tokio::test]
async fn voice_preset_fields_clear_on_null() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let resp = admin
        .post_json(
            "/api/v1/admin/tts/presets",
            &json!({"name": "Mine", "voice": "alba", "temperature": 0.7, "seed": 42}),
        )
        .await;
    resp.assert_success();
    let url = format!(
        "/api/v1/admin/tts/presets/{}",
        resp.json::<Value>()["id"].as_str().unwrap()
    );

    let kept: Value = admin
        .put_json(&url, &json!({"name": "Still mine"}))
        .await
        .json();
    assert_eq!(kept["voice"], "alba");
    assert_eq!(kept["seed"], 42);

    let cleared: Value = admin
        .put_json(
            &url,
            &json!({"voice": null, "temperature": null, "seed": null}),
        )
        .await
        .json();
    assert_eq!(cleared["name"], "Still mine");
    assert_eq!(cleared["voice"], Value::Null);
    assert_eq!(cleared["temperature"], Value::Null);
    assert_eq!(cleared["seed"], Value::Null);
}

#[tokio::test]
async fn job_limit_resets_to_default_on_null() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let limit = || async {
        let jobs: Value = admin.get("/api/v1/admin/jobs/concurrency").await.json();
        jobs["jobs"]
            .as_array()
            .unwrap()
            .iter()
            .find(|j| j["job_type"] == "book_enrich")
            .cloned()
            .expect("book_enrich is a known job type")
    };
    let default = limit().await["default"].as_u64().unwrap();
    let custom = if default == 3 { 5 } else { 3 };

    admin
        .put_json(
            "/api/v1/admin/jobs/concurrency",
            &json!({"job_type": "book_enrich", "concurrency": custom}),
        )
        .await
        .assert_ok();
    let set = limit().await;
    assert_eq!(set["concurrency"], custom);
    assert_eq!(set["is_default"], false);

    admin
        .put_json(
            "/api/v1/admin/jobs/concurrency",
            &json!({"job_type": "book_enrich", "concurrency": null}),
        )
        .await
        .assert_ok();
    let reset = limit().await;
    assert_eq!(reset["concurrency"], default);
    assert_eq!(reset["is_default"], true);

    admin
        .put_json(
            "/api/v1/admin/jobs/concurrency",
            &json!({"job_type": "book_enrich"}),
        )
        .await
        .assert_status(StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn book_fields_clear_on_null_and_stay_when_absent() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();
    let book_id = create_book(&server, "Clearable").await;
    let url = format!("/api/v1/library/books/{book_id}");
    let filled = json!({
        "description": "A blurb",
        "language": "en",
        "publisher": "Pub House",
        "pubdate": "2001-02-03",
        "page_count": 321,
        "narrator": "Someone",
    });
    admin
        .patch_json(&url, &filled)
        .await
        .assert_status(StatusCode::NO_CONTENT);

    admin
        .patch_json(&url, &json!({"title": "Clearable 2"}))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let kept: Value = admin.get(&url).await.json();
    for field in [
        "description",
        "language",
        "publisher",
        "page_count",
        "narrator",
    ] {
        assert_eq!(kept[field], filled[field], "{field} kept when absent");
    }
    assert!(!kept["pubdate"].is_null());

    let cleared = json!({
        "description": null,
        "language": "",
        "publisher": null,
        "pubdate": null,
        "page_count": null,
        "narrator": null,
    });
    admin
        .patch_json(&url, &cleared)
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let after: Value = admin.get(&url).await.json();
    for field in [
        "description",
        "language",
        "publisher",
        "pubdate",
        "page_count",
        "narrator",
    ] {
        assert_eq!(after[field], Value::Null, "{field} cleared");
    }
    assert_eq!(after["title"], "Clearable 2");
}

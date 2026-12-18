use crate::common::*;
use serde_json::{Value, json};
use uuid::Uuid;

// Provider API keys go out as a mask, never their value, and a save that sends the mask
// back (or leaves the key out) keeps the stored key.

const MASK: &str = "••••••";

struct Kind {
    path: &'static str,
    stored_key_sql: &'static str,
    provider_type: &'static str,
}

const KINDS: [Kind; 3] = [
    Kind {
        path: "/api/v1/admin/metadata/providers",
        stored_key_sql: "SELECT config->>'api_key' FROM metadata_providers WHERE id = $1",
        provider_type: "hardcover",
    },
    Kind {
        path: "/api/v1/admin/video-metadata/providers",
        stored_key_sql: "SELECT config->>'api_key' FROM video_metadata_providers WHERE id = $1",
        provider_type: "tmdb",
    },
    Kind {
        path: "/api/v1/admin/subtitle-providers",
        stored_key_sql: "SELECT config->>'api_key' FROM subtitle_providers WHERE id = $1",
        provider_type: "opensubtitles",
    },
];

async fn provider(server: &TestServer, kind: &Kind) -> Value {
    let list: Vec<Value> = server.admin_client().get(kind.path).await.json();
    list.into_iter()
        .find(|p| p["provider_type"] == kind.provider_type)
        .unwrap_or_else(|| panic!("no {} provider", kind.provider_type))
}

fn shown_key(provider: &Value) -> Value {
    provider["config_fields"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["key"] == "api_key")
        .unwrap()["current_value"]
        .clone()
}

async fn stored_key(server: &TestServer, kind: &Kind, id: Uuid) -> Option<String> {
    sqlx::query_scalar(kind.stored_key_sql)
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn save(server: &TestServer, kind: &Kind, id: Uuid, body: Value) {
    server
        .admin_client()
        .patch_json(&format!("{}/{id}", kind.path), &body)
        .await
        .assert_success();
}

#[tokio::test]
async fn saved_provider_keys_are_shown_masked() {
    let server = TestServer::start_api_only().await;
    for kind in &KINDS {
        let id: Uuid = provider(&server, kind).await["id"]
            .as_str()
            .unwrap()
            .parse()
            .unwrap();
        save(
            &server,
            kind,
            id,
            json!({ "config": { "api_key": "real-secret" } }),
        )
        .await;

        let p = provider(&server, kind).await;
        assert_eq!(shown_key(&p), json!(MASK), "{}", kind.path);
        assert!(!p.to_string().contains("real-secret"), "{}: {p}", kind.path);
        assert_eq!(
            stored_key(&server, kind, id).await.as_deref(),
            Some("real-secret")
        );
    }
}

#[tokio::test]
async fn unset_provider_keys_are_shown_empty() {
    let server = TestServer::start_api_only().await;
    for kind in &KINDS {
        let id: Uuid = provider(&server, kind).await["id"]
            .as_str()
            .unwrap()
            .parse()
            .unwrap();
        save(&server, kind, id, json!({ "config": { "api_key": null } })).await;
        assert_eq!(
            shown_key(&provider(&server, kind).await),
            Value::Null,
            "{}",
            kind.path
        );
    }
}

#[tokio::test]
async fn saving_the_mask_or_leaving_the_key_out_keeps_the_stored_key() {
    let server = TestServer::start_api_only().await;
    for kind in &KINDS {
        let id: Uuid = provider(&server, kind).await["id"]
            .as_str()
            .unwrap()
            .parse()
            .unwrap();
        save(
            &server,
            kind,
            id,
            json!({ "config": { "api_key": "real-secret" } }),
        )
        .await;

        save(&server, kind, id, json!({ "config": { "api_key": MASK } })).await;
        save(&server, kind, id, json!({ "enabled": true, "config": {} })).await;
        assert_eq!(
            stored_key(&server, kind, id).await.as_deref(),
            Some("real-secret"),
            "{}",
            kind.path
        );

        save(
            &server,
            kind,
            id,
            json!({ "config": { "api_key": "replaced" } }),
        )
        .await;
        assert_eq!(
            stored_key(&server, kind, id).await.as_deref(),
            Some("replaced"),
            "{}",
            kind.path
        );
    }
}

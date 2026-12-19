//! The want mode is the only per-title acquisition choice: every kind of title
//! sets it through one `auto-want` endpoint, and nothing reports "monitored".

use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

#[derive(Clone, Copy)]
enum Verb {
    Post,
    Put,
}

struct Kind {
    name: &'static str,
    create_path: &'static str,
    create_body: fn() -> Value,
    /// `{id}` is replaced by the title's id.
    want_path: &'static str,
    detail_path: &'static str,
    verb: Verb,
    mode: &'static str,
    table: &'static str,
}

const KINDS: &[Kind] = &[
    Kind {
        name: "show",
        create_path: "/api/v1/admin/tv/shows",
        create_body: || json!({ "title": "Want Show", "year": 2024 }),
        want_path: "/api/v1/admin/tv/shows/{id}/auto-want",
        detail_path: "/api/v1/admin/tv/shows/{id}",
        verb: Verb::Post,
        mode: "fill_gaps",
        table: "tv_shows",
    },
    Kind {
        name: "league",
        create_path: "/api/v1/admin/sports/leagues",
        create_body: || json!({ "title": "Want League" }),
        want_path: "/api/v1/admin/sports/leagues/{id}/auto-want",
        detail_path: "/api/v1/admin/sports/leagues/{id}",
        verb: Verb::Post,
        mode: "new_only",
        table: "tv_shows",
    },
    Kind {
        name: "author",
        create_path: "/api/v1/library/authors",
        create_body: || json!({ "name": "Want Author" }),
        want_path: "/api/v1/library/authors/{id}/auto-want",
        detail_path: "/api/v1/library/authors/{id}",
        verb: Verb::Put,
        mode: "new_only",
        table: "authors",
    },
    Kind {
        name: "series",
        create_path: "/api/v1/library/series",
        create_body: || json!({ "name": "Want Series" }),
        want_path: "/api/v1/library/series/{id}/auto-want",
        detail_path: "/api/v1/library/series/{id}",
        verb: Verb::Put,
        mode: "fill_gaps",
        table: "series",
    },
    Kind {
        name: "person",
        create_path: "/api/v1/admin/people",
        create_body: || json!({ "name": "Want Person" }),
        want_path: "/api/v1/admin/people/{id}/auto-want",
        detail_path: "/api/v1/admin/people/{id}",
        verb: Verb::Put,
        mode: "all",
        table: "people",
    },
];

impl Kind {
    async fn create(&self, server: &TestServer) -> Uuid {
        let resp = server
            .admin_client()
            .post_json(self.create_path, &(self.create_body)())
            .await;
        resp.assert_success();
        let body: Value = resp.json();
        body["id"]
            .as_str()
            .unwrap_or_else(|| panic!("{}: no id in {body}", self.name))
            .parse()
            .unwrap()
    }

    async fn set(&self, client: &TestClient, id: Uuid, mode: &str) -> TestResponse {
        let path = self.want_path.replace("{id}", &id.to_string());
        let body = json!({ "auto_want_mode": mode });
        match self.verb {
            Verb::Post => client.post_json(&path, &body).await,
            Verb::Put => client.put_json(&path, &body).await,
        }
    }

    async fn stored_mode(&self, server: &TestServer, id: Uuid) -> String {
        sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT auto_want_mode FROM {} WHERE id = $1",
            self.table
        )))
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
    }
}

fn find_monitor_key(value: &Value) -> Option<String> {
    match value {
        Value::Object(map) => map.iter().find_map(|(k, v)| {
            if k.contains("monitor") {
                Some(k.clone())
            } else {
                find_monitor_key(v)
            }
        }),
        Value::Array(items) => items.iter().find_map(find_monitor_key),
        _ => None,
    }
}

#[tokio::test]
async fn every_kind_sets_its_want_mode() {
    let server = TestServer::start_api_only().await;
    for kind in KINDS {
        let id = kind.create(&server).await;
        kind.set(&server.admin_client(), id, kind.mode)
            .await
            .assert_status(StatusCode::NO_CONTENT);
        assert_eq!(
            kind.stored_mode(&server, id).await,
            kind.mode,
            "{}",
            kind.name
        );

        kind.set(&server.admin_client(), id, "none")
            .await
            .assert_status(StatusCode::NO_CONTENT);
        assert_eq!(kind.stored_mode(&server, id).await, "none", "{}", kind.name);
    }
}

#[tokio::test]
async fn no_kind_reports_monitoring() {
    let server = TestServer::start_api_only().await;
    for kind in KINDS {
        let id = kind.create(&server).await;
        let detail = server
            .admin_client()
            .get(&kind.detail_path.replace("{id}", &id.to_string()))
            .await;
        detail.assert_ok();
        let body: Value = detail.json();
        assert_eq!(
            find_monitor_key(&body),
            None,
            "{} detail: {body}",
            kind.name
        );

        let list = server.admin_client().get(kind.create_path).await;
        list.assert_ok();
        let body: Value = list.json();
        assert_eq!(find_monitor_key(&body), None, "{} list: {body}", kind.name);
    }
}

#[tokio::test]
async fn an_unknown_mode_is_rejected() {
    let server = TestServer::start_api_only().await;
    for kind in KINDS {
        let id = kind.create(&server).await;
        kind.set(&server.admin_client(), id, "everything")
            .await
            .assert_status(StatusCode::BAD_REQUEST);
        assert_eq!(kind.stored_mode(&server, id).await, "none", "{}", kind.name);
    }
}

#[tokio::test]
async fn an_unknown_title_is_not_found() {
    let server = TestServer::start_api_only().await;
    for kind in KINDS {
        kind.set(&server.admin_client(), Uuid::now_v7(), kind.mode)
            .await
            .assert_status(StatusCode::NOT_FOUND);
    }
}

#[tokio::test]
async fn wanting_needs_a_contributor() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "want-viewer@test.com", "viewer").await;
    for kind in KINDS {
        let id = kind.create(&server).await;
        kind.set(&server.api_client(), id, kind.mode)
            .await
            .assert_status(StatusCode::UNAUTHORIZED);
        kind.set(&viewer, id, kind.mode)
            .await
            .assert_status(StatusCode::FORBIDDEN);
        assert_eq!(kind.stored_mode(&server, id).await, "none", "{}", kind.name);
    }
}

#[tokio::test]
async fn the_monitor_endpoints_are_gone() {
    let server = TestServer::start_api_only().await;
    let show = KINDS[0].create(&server).await;
    let body = json!({ "is_monitored": true, "auto_want_mode": "all" });
    let client = server.admin_client();
    for resp in [
        client
            .post_json(&format!("/api/v1/admin/tv/shows/{show}/monitor"), &body)
            .await,
        client
            .post_json(
                &format!("/api/v1/admin/sports/leagues/{show}/monitor"),
                &body,
            )
            .await,
        client
            .put_json(&format!("/api/v1/library/authors/{show}/monitoring"), &body)
            .await,
        client
            .put_json(&format!("/api/v1/library/series/{show}/monitoring"), &body)
            .await,
        client
            .put_json(&format!("/api/v1/admin/people/{show}/monitoring"), &body)
            .await,
    ] {
        assert!(
            matches!(
                resp.status,
                StatusCode::NOT_FOUND | StatusCode::METHOD_NOT_ALLOWED
            ),
            "{}",
            resp.status
        );
    }
}

#[tokio::test]
async fn starting_to_want_records_when() {
    let server = TestServer::start_api_only().await;
    for kind in KINDS.iter().filter(|k| k.table != "tv_shows") {
        let id = kind.create(&server).await;
        kind.set(&server.admin_client(), id, "new_only")
            .await
            .assert_status(StatusCode::NO_CONTENT);
        let since: Option<time::OffsetDateTime> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT want_since FROM {} WHERE id = $1",
            kind.table
        )))
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap();
        let since = since.unwrap_or_else(|| panic!("{}: want_since not set", kind.name));

        // Changing between wanting modes keeps the original start: "new" is
        // measured from when wanting began.
        kind.set(&server.admin_client(), id, "all")
            .await
            .assert_status(StatusCode::NO_CONTENT);
        let again: Option<time::OffsetDateTime> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT want_since FROM {} WHERE id = $1",
            kind.table
        )))
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap();
        assert_eq!(again, Some(since), "{}", kind.name);
    }
}

#[tokio::test]
async fn the_wanting_filter_lists_only_titles_that_want_something() {
    let server = TestServer::start_api_only().await;
    let wanting = KINDS[0].create(&server).await;
    let idle = KINDS[0].create(&server).await;
    KINDS[0]
        .set(&server.admin_client(), wanting, "new_only")
        .await
        .assert_status(StatusCode::NO_CONTENT);

    for (query, expect, reject) in [("true", wanting, idle), ("false", idle, wanting)] {
        let resp = server
            .admin_client()
            .get(&format!("/api/v1/admin/tv/shows?wanting={query}"))
            .await;
        resp.assert_ok();
        let body: Value = resp.json();
        let ids: Vec<&str> = body["items"]
            .as_array()
            .unwrap_or_else(|| panic!("no items in {body}"))
            .iter()
            .filter_map(|s| s["id"].as_str())
            .collect();
        assert!(
            ids.contains(&expect.to_string().as_str()),
            "wanting={query}: {ids:?}"
        );
        assert!(
            !ids.contains(&reject.to_string().as_str()),
            "wanting={query}: {ids:?}"
        );
    }
}

#[tokio::test]
async fn a_show_can_stop_refreshing_its_metadata() {
    let server = TestServer::start_api_only().await;
    let show = KINDS[0].create(&server).await;
    let path = format!("/api/v1/admin/tv/shows/{show}");

    let detail: Value = server.admin_client().get(&path).await.json();
    assert_eq!(detail["refresh_paused"], false);

    server
        .admin_client()
        .patch_json(&path, &json!({ "refresh_paused": true }))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let detail: Value = server.admin_client().get(&path).await.json();
    assert_eq!(detail["refresh_paused"], true);

    let due = kobbler_db::repositories::tv_shows::list_due_for_refresh(&server.pool)
        .await
        .unwrap();
    assert!(
        !due.iter().any(|s| s.id == show),
        "a paused show is never due"
    );
}

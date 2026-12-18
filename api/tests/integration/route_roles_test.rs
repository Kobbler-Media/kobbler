use crate::common::client::TestResponse;
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

// Server internals (proxy traffic, search backend, IPTV and provider settings, library-wide
// sweeps, media folder setup) are for admins; content work (chapters, ingest, sorting what
// a folder scan found) for contributors.
// The role check answers before any id is looked up.

enum Call {
    Get(String),
    Post(String, Value),
    Put(String, Value),
    Patch(String, Value),
    Delete(String),
}

impl Call {
    async fn send(&self, client: &TestClient) -> TestResponse {
        match self {
            Call::Get(p) => client.get(p).await,
            Call::Post(p, b) => client.post_json(p, b).await,
            Call::Put(p, b) => client.put_json(p, b).await,
            Call::Patch(p, b) => client.patch_json(p, b).await,
            Call::Delete(p) => client.delete(p).await,
        }
    }

    fn name(&self) -> String {
        match self {
            Call::Get(p) => format!("GET {p}"),
            Call::Post(p, _) => format!("POST {p}"),
            Call::Put(p, _) => format!("PUT {p}"),
            Call::Patch(p, _) => format!("PATCH {p}"),
            Call::Delete(p) => format!("DELETE {p}"),
        }
    }
}

fn admin_only() -> Vec<Call> {
    let id = Uuid::new_v4();
    let books = "/api/v1/admin/books";
    let roots = "/api/v1/admin/media-roots";
    vec![
        Call::Get("/api/v1/admin/proxy-logs".into()),
        Call::Delete("/api/v1/admin/proxy-logs".into()),
        Call::Get("/api/v1/admin/proxy-logs/export".into()),
        Call::Get(format!(
            "/api/v1/admin/proxy-logs/{id}/blob?blob_type=request"
        )),
        Call::Get(format!("/api/v1/admin/uuid-resolve?ids={id}")),
        Call::Get("/api/v1/admin/search/status".into()),
        Call::Get("/api/v1/admin/iptv/settings".into()),
        Call::Patch(
            format!("/api/v1/admin/metadata/providers/{id}"),
            json!({ "enabled": false }),
        ),
        Call::Post(format!("{books}/bulk-transcribe"), json!({})),
        Call::Post(format!("{books}/bulk-chapter-detect"), json!({})),
        Call::Post(format!("{books}/bulk-redetect-chapters"), json!({})),
        Call::Post(format!("{books}/bulk-ebook-extract"), json!({})),
        Call::Post(format!("{books}/repair-ebooks?dry_run=true"), json!({})),
        Call::Post(
            format!("{books}/repair-audiobook-chapters?dry_run=true"),
            json!({}),
        ),
        Call::Post(format!("{books}/kepubify-synced"), json!({})),
        Call::Post(
            "/api/v1/admin/media-roots".into(),
            json!({ "path": "/nowhere", "name": "Nowhere", "media_type": "movie" }),
        ),
        Call::Get(format!("{roots}/{id}")),
        Call::Put(format!("{roots}/{id}"), json!({})),
        Call::Delete(format!("{roots}/{id}")),
        Call::Post(format!("{roots}/{id}/set-default"), json!({})),
        Call::Post(format!("{roots}/{id}/scan"), json!({})),
        Call::Get(format!("{roots}/{id}/files")),
        Call::Get(format!("{roots}/{id}/directories")),
        Call::Post(
            format!("{roots}/{id}/directory-action"),
            json!({ "directory": "x", "action": "ignore" }),
        ),
        Call::Post(format!("{roots}/{id}/reorganize"), json!({})),
        Call::Post(format!("{roots}/{id}/backfill"), json!({})),
        Call::Post(format!("{roots}/{id}/write-sidecars"), json!({})),
        Call::Post(format!("{roots}/{id}/write-images"), json!({})),
        Call::Post(format!("{roots}/{id}/reinterpret"), json!({})),
        Call::Post(format!("{roots}/{id}/match-to-library"), json!({})),
        Call::Post(format!("{roots}/sidecar-rewrite"), json!({})),
        Call::Get("/api/v1/admin/filesystem/browse?path=/nowhere".into()),
        Call::Get("/api/v1/admin/filesystem/detect-media-type?path=/nowhere".into()),
    ]
}

fn contributor() -> Vec<Call> {
    let (file, chapter, item) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
    // Not a uuid, so a caller who gets past the role check stops at a 400 before any
    // job is queued or Audnexus is asked.
    let b = "/api/v1/admin/books/not-a-book";
    let span = json!({ "start_seconds": 0.0, "end_seconds": 1.0 });
    vec![
        Call::Put(format!("{b}/audio/{file}/chapters"), json!([])),
        Call::Patch(format!("{b}/chapters/{chapter}"), span),
        Call::Delete(format!("{b}/chapters/{chapter}")),
        Call::Post(format!("{b}/generate-chapters"), json!({})),
        Call::Post(format!("{b}/probe-audio"), json!({})),
        Call::Post(
            format!("{b}/fetch-chapters"),
            json!({ "asin": "B000000000" }),
        ),
        Call::Post(format!("{b}/detect-chapters"), json!({})),
        Call::Post(format!("{b}/detect-text-chapters"), json!({})),
        Call::Post(format!("{b}/extract-text"), json!({})),
        Call::Put(format!("{b}/audio-files/order"), json!({ "file_ids": [] })),
        Call::Get("/api/v1/admin/iptv/unmatched".into()),
        Call::Post(
            format!("/api/v1/library/authors/{item}/want-pending"),
            json!({}),
        ),
        Call::Delete(format!("/api/v1/library/authors/{item}/want-pending")),
        Call::Post(
            format!("/api/v1/library/series/{item}/want-pending"),
            json!({}),
        ),
        Call::Delete(format!("/api/v1/library/series/{item}/want-pending")),
        // An unknown stream session: a caller past the role check gets a 404.
        Call::Post(format!("/api/v1/admin/stream/{item}/keep"), json!({})),
        Call::Post(
            format!("/api/v1/admin/ingest-queue/{item}/apply-metadata"),
            json!({}),
        ),
        Call::Post(
            format!("/api/v1/admin/ingest-queue/{item}/extract-metadata"),
            json!({}),
        ),
        // Empty provider fields: a caller past the role check stops at a 400.
        Call::Post(
            format!("/api/v1/library/authors/{item}/apply-metadata"),
            json!({ "provider": "", "provider_id": "" }),
        ),
        Call::Post(
            format!("/api/v1/library/series/{item}/apply-metadata"),
            json!({ "provider": "", "provider_id": "" }),
        ),
        Call::Post(format!("/api/v1/library/authors/{item}/refresh"), json!({})),
        Call::Post(format!("/api/v1/library/series/{item}/refresh"), json!({})),
        Call::Post(
            format!("/api/v1/library/books/{item}/files/{file}/move"),
            json!({ "target_book_id": item }),
        ),
        Call::Post(
            format!("/api/v1/admin/books/{item}/move-to-media-root"),
            json!({ "media_root_id": item }),
        ),
        // Curation, not deletion: dropping a want, stopping a download or job still
        // running, clearing an upload from the queue, folding duplicates together.
        Call::Delete(format!("/api/v1/admin/wanted/{item}")),
        Call::Post(format!("/api/v1/admin/downloads/{item}/cancel"), json!({})),
        Call::Post(format!("/api/v1/admin/jobs/{item}/cancel"), json!({})),
        Call::Delete(format!("/api/v1/admin/ingest-queue/{item}")),
        Call::Post(
            "/api/v1/library/series/merge".into(),
            json!({ "source_id": item, "target_id": file }),
        ),
        Call::Post(
            "/api/v1/library/authors/merge".into(),
            json!({ "source_id": item, "target_id": file }),
        ),
    ]
}

// Removing anything from the library, or its files from disk, is for admins.
// Unknown ids: an admin past the role check gets a 404 or a no-op.
fn deleting() -> Vec<Call> {
    let (id, file) = (Uuid::new_v4(), Uuid::new_v4());
    let (tv, sports) = ("/api/v1/admin/tv", "/api/v1/admin/sports");
    let mut calls = vec![
        Call::Delete(format!("/api/v1/admin/movies/{id}")),
        Call::Delete(format!("/api/v1/admin/movies/{id}/files/{file}")),
        Call::Delete(format!("{tv}/shows/{id}")),
        Call::Delete(format!("{tv}/seasons/{id}")),
        Call::Delete(format!("{tv}/episodes/{id}")),
        Call::Delete(format!("{tv}/episodes/{id}/files/{file}")),
        Call::Delete(format!("{sports}/leagues/{id}")),
        Call::Delete(format!("{sports}/events/{id}")),
        Call::Post(
            format!("/api/v1/admin/library/movie/{id}/replace"),
            json!({ "file_id": file }),
        ),
        Call::Delete(format!("/api/v1/library/books/{id}")),
        Call::Delete(format!("/api/v1/library/books/{id}/files/{file}")),
        Call::Delete("/api/v1/library/books/unavailable".into()),
        Call::Delete(format!("/api/v1/library/series/{id}")),
        Call::Delete(format!("/api/v1/library/authors/{id}")),
        Call::Delete(format!("/api/v1/admin/people/{id}")),
        Call::Delete(format!("/api/v1/admin/iptv/groups/{id}")),
        Call::Post("/api/v1/admin/iptv/channels/cleanup".into(), json!({})),
        Call::Delete(format!("/api/v1/admin/downloads/{id}")),
        Call::Delete("/api/v1/admin/jobs/completed".into()),
        Call::Delete(format!("/api/v1/admin/jobs/{id}")),
    ];
    for action in ["delete_files", "delete_episodes"] {
        calls.push(Call::Post(
            format!("{tv}/episodes/bulk"),
            json!({ "action": action, "episode_ids": [id] }),
        ));
    }
    for (kind, delete_files) in [("movie", true), ("show", false), ("book", true)] {
        calls.push(Call::Post(
            "/api/v1/admin/library/bulk-delete".into(),
            json!({ "kind": kind, "ids": [id], "delete_files": delete_files }),
        ));
    }
    calls
}

// Wanting is adding to the library. Unknown ids: a caller past the role check gets a 404
// before anything is queued.
fn wanting() -> Vec<Call> {
    let id = Uuid::new_v4();
    let (tv, sports) = ("/api/v1/admin/tv", "/api/v1/admin/sports");
    let mode = json!({ "auto_want_mode": "none" });
    let grab = json!({ "source": "manual", "release": {} });
    let mut calls = vec![
        Call::Post(format!("/api/v1/admin/movies/{id}/want"), json!({})),
        Call::Delete(format!("/api/v1/admin/movies/{id}/want")),
        Call::Post(format!("/api/v1/admin/movies/{id}/queue"), grab.clone()),
        Call::Post(format!("{tv}/episodes/{id}/queue"), grab.clone()),
        Call::Post(format!("{sports}/events/{id}/queue"), grab),
        Call::Post(
            format!("{tv}/episodes/bulk"),
            json!({ "action": "unwant", "episode_ids": [id] }),
        ),
        Call::Post(format!("{tv}/shows/{id}/auto-want"), mode.clone()),
        Call::Post(format!("{tv}/seasons/{id}/auto-want"), mode.clone()),
        Call::Post(format!("{sports}/leagues/{id}/auto-want"), mode.clone()),
        Call::Post(format!("{sports}/seasons/{id}/auto-want"), mode),
        Call::Post(format!("/api/v1/library/books/{id}/want"), json!({})),
        Call::Post(format!("/api/v1/library/books/{id}/skip"), json!({})),
        Call::Post(
            "/api/v1/library/search/download".into(),
            json!({ "release": {}, "book_id": id }),
        ),
    ];
    for path in [
        format!("{tv}/shows/{id}/want-all-missing"),
        format!("{tv}/seasons/{id}/want"),
        format!("{tv}/episodes/{id}/want"),
        format!("{sports}/leagues/{id}/want-all-missing"),
        format!("{sports}/seasons/{id}/want"),
        format!("{sports}/events/{id}/want"),
    ] {
        calls.push(Call::Post(path.clone(), json!({})));
        calls.push(Call::Delete(path));
    }
    calls
}

// Unknown ids and empty lists: a caller past the role check gets a 404, 400 or a no-op.
fn sorting() -> Vec<Call> {
    let (root, file, item) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
    let files = "/api/v1/admin/media-roots/files";
    let none = json!({ "file_ids": [] });
    let pick = json!({ "provider": "tmdb", "provider_id": "1", "title": "Nothing" });
    let link = json!({ "entity_type": "movie", "entity_id": item });
    let queue = "/api/v1/admin/ingest-queue";
    vec![
        Call::Get("/api/v1/admin/media-roots".into()),
        Call::Get(format!("/api/v1/admin/media-roots/{root}/inbox")),
        Call::Get("/api/v1/admin/identify/search?q=&domain=video".into()),
        Call::Post(format!("{files}/{file}/match"), pick),
        Call::Post(format!("{files}/{file}/add"), json!({})),
        Call::Post(format!("{files}/{file}/link"), link),
        Call::Post(format!("{files}/bulk-resolve"), none.clone()),
        Call::Post(
            format!("{files}/bulk-manual-resolve"),
            json!({ "file_ids": [], "provider": "tmdb", "provider_id": "1", "title": "Nothing" }),
        ),
        Call::Post(
            format!("{files}/bulk-link"),
            json!({ "file_ids": [], "entity_type": "movie", "entity_id": item }),
        ),
        Call::Post(format!("{files}/bulk-ignore"), none.clone()),
        Call::Post(format!("{files}/bulk-rematch"), none.clone()),
        Call::Post(
            format!("{files}/place-episodes"),
            json!({ "file_ids": [], "season": 1, "start_episode": 1, "provider": "tmdb", "provider_id": "1", "title": "Nothing" }),
        ),
        Call::Get(queue.into()),
        Call::Post(format!("{queue}/{item}/approve"), json!({})),
        Call::Post(format!("{queue}/{item}/reject"), json!({})),
        Call::Post(format!("{queue}/{item}/restore"), json!({})),
        Call::Post(format!("{queue}/batch-reject"), json!({ "ids": [] })),
    ]
}

async fn statuses(client: &TestClient, calls: &[Call]) -> Vec<(String, StatusCode)> {
    let mut out = Vec::new();
    for call in calls {
        out.push((call.name(), call.send(client).await.status));
    }
    out
}

fn assert_all(got: &[(String, StatusCode)], forbidden: bool) {
    let wrong: Vec<_> = got
        .iter()
        .filter(|(_, s)| (*s == StatusCode::FORBIDDEN) != forbidden)
        .collect();
    assert!(
        wrong.is_empty(),
        "expected {}: {wrong:?}",
        if forbidden { "403" } else { "not 403" }
    );
}

#[tokio::test]
async fn viewers_reach_neither_admin_nor_curation_routes() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;

    assert_all(&statuses(&viewer, &admin_only()).await, true);
    assert_all(&statuses(&viewer, &contributor()).await, true);
    assert_all(&statuses(&viewer, &sorting()).await, true);
    assert_all(&statuses(&viewer, &wanting()).await, true);
    assert_all(&statuses(&viewer, &deleting()).await, true);
}

#[tokio::test]
async fn contributors_add_but_do_not_delete() {
    let server = TestServer::start_api_only().await;
    let contributor_client = create_user_client(&server, "c@test.com", "contributor").await;

    assert_all(&statuses(&contributor_client, &deleting()).await, true);
}

#[tokio::test]
async fn contributors_curate_books_but_not_server_internals() {
    let server = TestServer::start_api_only().await;
    let contributor_client = create_user_client(&server, "c@test.com", "contributor").await;

    assert_all(&statuses(&contributor_client, &admin_only()).await, true);
    assert_all(&statuses(&contributor_client, &contributor()).await, false);
}

#[tokio::test]
async fn contributors_sort_new_files_but_not_folder_setup() {
    let server = TestServer::start_api_only().await;
    let contributor_client = create_user_client(&server, "c@test.com", "contributor").await;

    assert_all(&statuses(&contributor_client, &sorting()).await, false);
}

#[tokio::test]
async fn contributors_want_and_unwant() {
    let server = TestServer::start_api_only().await;
    let contributor_client = create_user_client(&server, "c@test.com", "contributor").await;

    assert_all(&statuses(&contributor_client, &wanting()).await, false);
}

#[tokio::test]
async fn admins_reach_every_gated_route() {
    let server = TestServer::start_api_only().await;
    let admin = server.admin_client();

    assert_all(&statuses(&admin, &admin_only()).await, false);
    assert_all(&statuses(&admin, &contributor()).await, false);
    assert_all(&statuses(&admin, &sorting()).await, false);
    assert_all(&statuses(&admin, &wanting()).await, false);
    assert_all(&statuses(&admin, &deleting()).await, false);
    admin.get("/api/v1/admin/proxy-logs").await.assert_ok();
    admin.get("/api/v1/admin/search/status").await.assert_ok();
    admin.get("/api/v1/admin/iptv/settings").await.assert_ok();
}

#[tokio::test]
async fn transcribing_one_book_stays_open_to_listeners() {
    let server = TestServer::start_api_only().await;
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
    let book = create_book(&server, "Listen").await;

    let resp = viewer
        .post_json(
            &format!("/api/v1/admin/books/{book}/transcribe"),
            &json!({}),
        )
        .await;
    assert_ne!(resp.status, StatusCode::FORBIDDEN, "{}", resp.text());
}

#[tokio::test]
async fn gated_routes_still_need_a_session() {
    let server = TestServer::start_api_only().await;
    let anonymous = TestClient::new(&server.api_url);

    for call in admin_only()
        .into_iter()
        .chain(contributor())
        .chain(sorting())
        .chain(wanting())
        .chain(deleting())
    {
        let status = call.send(&anonymous).await.status;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{}", call.name());
    }
}

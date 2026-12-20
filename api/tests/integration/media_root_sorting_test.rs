//! The "To sort" inbox: listing what still needs a decision, placing a run of
//! files as consecutive episodes, and linking one title to several providers.

use crate::common::*;
use kobbler_db::repositories::media_root_files;
use kobbler_db::repositories::media_root_files::MediaRootFileInput;
use reqwest::StatusCode;
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

async fn create_root(server: &TestServer, media_type: &str, auto_add: bool) -> (Uuid, TempDir) {
    let dir = TempDir::new().unwrap();
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/media-roots",
            &json!({
                "path": dir.path().to_string_lossy(),
                "name": format!("Sort {media_type}"),
                "media_type": media_type,
                "auto_add": auto_add,
            }),
        )
        .await;
    resp.assert_status(StatusCode::CREATED);
    let id = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    (id, dir)
}

async fn insert_file(
    server: &TestServer,
    root_id: Uuid,
    name: &str,
    interpretation: &Value,
    status: &str,
    candidates: &Value,
) -> Uuid {
    let (id, _) = media_root_files::upsert_by_path(
        &server.pool,
        MediaRootFileInput {
            media_root_id: root_id,
            file_path: format!("/media/{root_id}/{name}"),
            file_name: name.to_string(),
            file_size: Some(1_000_000),
            file_mtime: None,
            file_fingerprint: None,
        },
    )
    .await
    .unwrap();
    media_root_files::set_interpreted(&server.pool, id, interpretation)
        .await
        .unwrap();
    match status {
        "identified" => {}
        "review" => media_root_files::set_review(&server.pool, id, candidates)
            .await
            .unwrap(),
        "ambiguous" => media_root_files::set_ambiguous(&server.pool, id, candidates)
            .await
            .unwrap(),
        "unmatched" => media_root_files::set_unmatched(&server.pool, id)
            .await
            .unwrap(),
        "ignored" => media_root_files::set_ignored(&server.pool, id)
            .await
            .unwrap(),
        "added" => media_root_files::set_added(&server.pool, id, "movie", Uuid::now_v7())
            .await
            .unwrap(),
        other => panic!("unsupported status {other}"),
    }
    id
}

fn show_candidate() -> Value {
    json!([{
        "provider": "tmdb",
        "provider_id": "95396",
        "title": "Severance",
        "year": 2022,
        "poster_url": "https://image.example/severance.jpg",
        "confidence": 0.97
    }])
}

async fn file_row(server: &TestServer, id: Uuid) -> media_root_files::MediaRootFileRow {
    media_root_files::get_by_id(&server.pool, id)
        .await
        .unwrap()
        .unwrap()
}

// =============================================================================
// Inbox
// =============================================================================

#[tokio::test]
async fn inbox_lists_only_files_waiting_for_a_decision() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "tv", false).await;
    let interp = json!({"show_name": "Severance", "season": 2, "episodes": [1]});
    let ready = insert_file(
        &server,
        root,
        "Severance.S02E01.mkv",
        &interp,
        "review",
        &show_candidate(),
    )
    .await;
    let lost = insert_file(
        &server,
        root,
        "title_t00.mkv",
        &json!({}),
        "unmatched",
        &json!([]),
    )
    .await;
    insert_file(&server, root, "done.mkv", &interp, "added", &json!([])).await;
    insert_file(&server, root, "skip.mkv", &interp, "ignored", &json!([])).await;

    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/media-roots/{root}/inbox"))
        .await;
    resp.assert_ok();
    let body: Value = resp.json();
    let items = body["items"].as_array().unwrap();
    let ids: Vec<&str> = items.iter().map(|i| i["id"].as_str().unwrap()).collect();
    assert_eq!(
        ids.len(),
        2,
        "added and ignored files are sorted already: {body}"
    );
    assert!(ids.contains(&ready.to_string().as_str()));
    assert!(ids.contains(&lost.to_string().as_str()));
    assert_eq!(body["total"], 2);

    let r = items.iter().find(|i| i["id"] == ready.to_string()).unwrap();
    assert_eq!(r["match_status"], "review");
    assert_eq!(r["candidate"]["title"], "Severance");
    assert_eq!(r["candidate"]["provider_id"], "95396");
    assert_eq!(
        r["candidate"]["poster_url"],
        "https://image.example/severance.jpg"
    );
    assert_eq!(r["candidate_count"], 1);
    assert_eq!(r["interpretation"]["season"], 2);
    let l = items.iter().find(|i| i["id"] == lost.to_string()).unwrap();
    assert!(l["candidate"].is_null());
}

#[tokio::test]
async fn inbox_is_empty_when_everything_is_sorted() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", false).await;
    insert_file(&server, root, "a.mkv", &json!({}), "added", &json!([])).await;

    let body: Value = server
        .admin_client()
        .get(&format!("/api/v1/admin/media-roots/{root}/inbox"))
        .await
        .json();
    assert_eq!(body["items"], json!([]));
    assert_eq!(body["total"], 0);
}

#[tokio::test]
async fn inbox_unknown_root_is_404() {
    let server = TestServer::start_api_only().await;
    server
        .admin_client()
        .get(&format!(
            "/api/v1/admin/media-roots/{}/inbox",
            Uuid::now_v7()
        ))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn contributors_see_the_inbox_and_viewers_do_not() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", false).await;
    insert_file(
        &server,
        root,
        "lost.mkv",
        &json!({}),
        "unmatched",
        &json!([]),
    )
    .await;
    let path = format!("/api/v1/admin/media-roots/{root}/inbox");

    let resp = create_user_client(&server, "contributor@sort.test", "contributor")
        .await
        .get(&path)
        .await;
    resp.assert_ok();
    assert_eq!(resp.json::<Value>()["total"], 1);
    create_user_client(&server, "viewer@sort.test", "viewer")
        .await
        .get(&path)
        .await
        .assert_status(StatusCode::FORBIDDEN);
    server
        .api_client()
        .get(&path)
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
}

// =============================================================================
// Place a run of files as episodes
// =============================================================================

async fn disc_files(server: &TestServer, root: Uuid, n: usize) -> Vec<Uuid> {
    let mut ids = Vec::new();
    for i in 0..n {
        ids.push(
            insert_file(
                server,
                root,
                &format!("title_t0{i}.mkv"),
                &json!({}),
                "unmatched",
                &json!([]),
            )
            .await,
        );
    }
    ids
}

/// Files in the order given become consecutive episodes.
fn place_body(file_ids: &[Uuid], season: i64, start: i64) -> Value {
    let placements: Vec<Value> = file_ids
        .iter()
        .zip(start..)
        .map(|(id, n)| json!({"file_id": id, "season": season, "episodes": [n]}))
        .collect();
    json!({
        "placements": placements,
        "provider": "tmdb",
        "provider_id": "95396",
        "title": "Severance",
        "year": 2022,
        "identifiers": {"tvdb_id": "371980"}
    })
}

#[tokio::test]
async fn place_episodes_gives_each_file_its_episodes() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "tv", false).await;
    let ids = disc_files(&server, root, 3).await;
    let placed = [
        (ids[2], 2, json!([7])),
        (ids[0], 0, json!([1])),
        (ids[1], 3, json!([4, 5])),
    ];
    let mut body = place_body(&ids, 1, 1);
    body["placements"] = placed
        .iter()
        .map(|(id, season, eps)| json!({"file_id": id, "season": season, "episodes": eps}))
        .collect();

    let resp = server
        .admin_client()
        .post_json("/api/v1/admin/media-roots/files/place-episodes", &body)
        .await;
    resp.assert_ok();
    assert_eq!(resp.json::<Value>()["placed"], 3);

    for (id, season, episodes) in placed {
        let f = file_row(&server, id).await;
        assert_eq!(f.match_status, "review", "placed files wait to be added");
        let interp = f.interpretation.unwrap();
        assert_eq!(interp["season"], season);
        assert_eq!(interp["episodes"], episodes);
        assert_eq!(interp["placed_by_user"], true);
        let c = &f.match_candidates.unwrap()[0];
        assert_eq!(c["title"], "Severance");
        assert_eq!(c["provider_id"], "95396");
        assert_eq!(c["identifiers"]["tvdb_id"], "371980");
    }
}

#[tokio::test]
async fn placed_episodes_land_in_the_library_with_every_provider_id() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "tv", false).await;
    let ids = disc_files(&server, root, 2).await;
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/media-roots/files/place-episodes",
            &place_body(&ids, 2, 9),
        )
        .await
        .assert_ok();

    for id in &ids {
        server
            .admin_client()
            .post(&format!("/api/v1/admin/media-roots/files/{id}/add"))
            .await
            .assert_ok();
    }

    let eps: Vec<(String, String)> = sqlx::query_as(
        "SELECT s.season_identifier, e.episode_identifier FROM tv_episodes e
         JOIN tv_seasons s ON s.id = e.season_id ORDER BY e.episode_sort_order",
    )
    .fetch_all(&server.pool)
    .await
    .unwrap();
    assert_eq!(
        eps,
        vec![("2".into(), "9".into()), ("2".into(), "10".into())]
    );
    let ids: Value =
        sqlx::query_scalar("SELECT identifiers FROM tv_shows WHERE title = 'Severance'")
            .fetch_one(&server.pool)
            .await
            .unwrap();
    assert_eq!(ids["tmdb_id"], "95396");
    assert_eq!(ids["tvdb_id"], "371980");
}

#[tokio::test]
async fn place_episodes_rejects_bad_requests() {
    let server = TestServer::start_api_only().await;
    let (tv, _a) = create_root(&server, "tv", false).await;
    let (movies, _b) = create_root(&server, "movie", false).await;
    let ids = disc_files(&server, tv, 1).await;
    let movie_file = disc_files(&server, movies, 1).await;
    let c = server.admin_client();
    let path = "/api/v1/admin/media-roots/files/place-episodes";

    c.post_json(path, &place_body(&[], 1, 1))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    c.post_json(path, &place_body(&ids, 1, 0))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    c.post_json(path, &place_body(&ids, -1, 1))
        .await
        .assert_status(StatusCode::UNPROCESSABLE_ENTITY);
    c.post_json(path, &place_body(&[ids[0], ids[0]], 1, 1))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    let mut empty = place_body(&ids, 1, 1);
    empty["placements"][0]["episodes"] = json!([]);
    c.post_json(path, &empty)
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    // One bad file refuses them all.
    c.post_json(path, &place_body(&[ids[0], Uuid::now_v7()], 1, 1))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    c.post_json(path, &place_body(&movie_file, 1, 1))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    c.post_json(path, &place_body(&[Uuid::now_v7()], 1, 1))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    // Nothing was half-applied by the refusals.
    assert_eq!(file_row(&server, ids[0]).await.match_status, "unmatched");
}

#[tokio::test]
async fn viewers_cannot_place_episodes() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "tv", false).await;
    let ids = disc_files(&server, root, 1).await;
    let path = "/api/v1/admin/media-roots/files/place-episodes";
    create_user_client(&server, "viewer@place.test", "viewer")
        .await
        .post_json(path, &place_body(&ids, 1, 1))
        .await
        .assert_status(StatusCode::FORBIDDEN);
    server
        .api_client()
        .post_json(path, &place_body(&ids, 1, 1))
        .await
        .assert_status(StatusCode::UNAUTHORIZED);
    assert_eq!(file_row(&server, ids[0]).await.match_status, "unmatched");
}

#[tokio::test]
async fn contributors_place_and_add_episodes() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "tv", false).await;
    let ids = disc_files(&server, root, 1).await;
    let c = create_user_client(&server, "contributor@place.test", "contributor").await;

    c.post_json(
        "/api/v1/admin/media-roots/files/place-episodes",
        &place_body(&ids, 1, 1),
    )
    .await
    .assert_ok();
    c.post(&format!("/api/v1/admin/media-roots/files/{}/add", ids[0]))
        .await
        .assert_ok();

    assert_eq!(file_row(&server, ids[0]).await.match_status, "added");
}

// =============================================================================
// The To sort count
// =============================================================================

#[tokio::test]
async fn stats_count_every_file_waiting_in_any_folder() {
    let server = TestServer::start_api_only().await;
    let (tv, _a) = create_root(&server, "tv", false).await;
    let (movies, _b) = create_root(&server, "movie", false).await;
    disc_files(&server, tv, 2).await;
    let interp = json!({"movie_title": "Heat"});
    insert_file(&server, movies, "heat.mkv", &interp, "review", &json!([])).await;
    insert_file(&server, movies, "done.mkv", &interp, "added", &json!([])).await;
    insert_file(&server, movies, "skip.mkv", &interp, "ignored", &json!([])).await;

    let stats: Value = server
        .admin_client()
        .get("/api/v1/library/stats")
        .await
        .json();

    assert_eq!(stats["files_to_sort"], 3, "{stats}");
}

// =============================================================================
// One title, several providers
// =============================================================================

async fn movie_ids(server: &TestServer, title: &str) -> Value {
    sqlx::query_scalar("SELECT identifiers FROM movies WHERE title = $1")
        .bind(title)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn match_with_extra_identifiers_stores_them_all() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", true).await;
    let id = insert_file(
        &server,
        root,
        "matrix.mkv",
        &json!({"movie_title": "The Matrix"}),
        "unmatched",
        &json!([]),
    )
    .await;

    let resp = server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/media-roots/files/{id}/match"),
            &json!({
                "provider": "tmdb", "provider_id": "603", "title": "The Matrix", "year": 1999,
                "identifiers": {"imdb_id": "tt0133093", "tvdb_id": "169"}
            }),
        )
        .await;
    resp.assert_ok();
    assert_eq!(resp.json::<Value>()["status"], "resolved");
    let ids = movie_ids(&server, "The Matrix").await;
    assert_eq!(ids["tmdb_id"], "603");
    assert_eq!(ids["imdb_id"], "tt0133093");
    assert_eq!(ids["tvdb_id"], "169");
}

#[tokio::test]
async fn confirmed_match_keeps_extra_identifiers_until_added() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", false).await;
    let id = insert_file(
        &server,
        root,
        "dune.mkv",
        &json!({}),
        "unmatched",
        &json!([]),
    )
    .await;
    let c = server.admin_client();
    c.post_json(
        &format!("/api/v1/admin/media-roots/files/{id}/match"),
        &json!({"provider": "tmdb", "provider_id": "693134", "title": "Dune: Part Two", "identifiers": {"imdb_id": "tt15239678"}}),
    )
    .await
    .assert_ok();
    c.post(&format!("/api/v1/admin/media-roots/files/{id}/add"))
        .await
        .assert_ok();

    let ids = movie_ids(&server, "Dune: Part Two").await;
    assert_eq!(ids["imdb_id"], "tt15239678");
    assert_eq!(ids["tmdb_id"], "693134");
}

#[tokio::test]
async fn details_from_another_source_still_joins_the_existing_tmdb_title() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", true).await;
    sqlx::query("INSERT INTO movies (id, title, year, identifiers) VALUES ($1, 'Heat', 1995, '{\"tmdb_id\":\"949\"}')")
        .bind(Uuid::now_v7())
        .execute(&server.pool)
        .await
        .unwrap();
    let id = insert_file(
        &server,
        root,
        "heat.mkv",
        &json!({}),
        "unmatched",
        &json!([]),
    )
    .await;

    server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/media-roots/files/{id}/match"),
            &json!({"provider": "omdb", "provider_id": "tt0113277", "title": "Heat", "year": 1995,
                    "identifiers": {"tmdb_id": "949", "imdb_id": "tt0113277"}}),
        )
        .await
        .assert_ok();

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM movies WHERE title = 'Heat'")
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_eq!(
        count, 1,
        "the TMDB id finds the movie already in the library"
    );
    let ids = movie_ids(&server, "Heat").await;
    assert_eq!(ids["imdb_id"], "tt0113277");
}

#[tokio::test]
async fn bulk_manual_resolve_carries_extra_identifiers() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", false).await;
    let id = insert_file(
        &server,
        root,
        "alien.mkv",
        &json!({}),
        "unmatched",
        &json!([]),
    )
    .await;

    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/media-roots/files/bulk-manual-resolve",
            &json!({"file_ids": [id], "provider": "tmdb", "provider_id": "348", "title": "Alien",
                    "identifiers": {"imdb_id": "tt0078748"}}),
        )
        .await;
    resp.assert_status(StatusCode::ACCEPTED);
    let job: Value = sqlx::query_scalar(
        "SELECT payload FROM job_status WHERE job_type = 'media_root_bulk_resolve'",
    )
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert_eq!(job["candidate"]["identifiers"]["imdb_id"], "tt0078748");
}

#[tokio::test]
async fn extra_identifiers_must_be_provider_ids() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "movie", true).await;
    let id = insert_file(&server, root, "x.mkv", &json!({}), "unmatched", &json!([])).await;
    server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/media-roots/files/{id}/match"),
            &json!({"provider": "tmdb", "provider_id": "1", "title": "X", "identifiers": {"title": "not an id"}}),
        )
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    assert_eq!(file_row(&server, id).await.match_status, "unmatched");
}

/// Identify hands a sport folder a league, and each file lands on that league's season.
#[tokio::test]
async fn a_league_match_puts_files_in_their_season() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "sport", true).await;
    let league = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_shows (id, title, content_category, identifiers)
         VALUES ($1, 'Formula 1', 'sport', '{\"thesportsdb\":\"4370\"}')",
    )
    .bind(league)
    .execute(&server.pool)
    .await
    .unwrap();
    let read = |season: Option<u32>| json!({"path": "", "success": true, "season": season});

    for (name, interpretation, season) in [
        ("F1 Monaco Race.mkv", read(Some(2023)), "2023"),
        ("F1.2024.Monaco.1920x1080.mkv", read(None), "2024"),
        ("F1 2025/Monaco/Race.mkv", read(None), "2025"),
    ] {
        let id = insert_file(
            &server,
            root,
            name,
            &interpretation,
            "unmatched",
            &json!([]),
        )
        .await;
        server
            .admin_client()
            .post_json(
                &format!("/api/v1/admin/media-roots/files/{id}/match"),
                &json!({"provider": "thesportsdb", "provider_id": "4370", "title": "Formula 1"}),
            )
            .await
            .assert_ok();
        let landed: (Uuid, String) = sqlx::query_as(
            "SELECT s.show_id, s.season_identifier
             FROM tv_episode_files f
             JOIN tv_episode_file_episodes fe ON fe.episode_file_id = f.id
             JOIN tv_episodes e ON e.id = fe.episode_id
             JOIN tv_seasons s ON s.id = e.season_id
             WHERE f.file_path LIKE '%' || $1",
        )
        .bind(name)
        .fetch_one(&server.pool)
        .await
        .unwrap();
        assert_eq!(landed, (league, season.to_string()), "{name}");
    }
}

/// A league that isn't followed yet is added under the id its events are fetched by.
#[tokio::test]
async fn a_new_league_is_added_once() {
    let server = TestServer::start_api_only().await;
    let (root, _dir) = create_root(&server, "sport", true).await;
    for name in ["MotoGP 2025 Round 1.mkv", "MotoGP 2025 Round 2.mkv"] {
        let read = json!({"path": "", "success": true});
        let id = insert_file(&server, root, name, &read, "unmatched", &json!([])).await;
        server
            .admin_client()
            .post_json(
                &format!("/api/v1/admin/media-roots/files/{id}/match"),
                &json!({"provider": "thesportsdb", "provider_id": "lg-46", "title": "MotoGP"}),
            )
            .await
            .assert_ok();
    }
    let leagues: Vec<(String, String, Value)> =
        sqlx::query_as("SELECT title, content_category, identifiers FROM tv_shows")
            .fetch_all(&server.pool)
            .await
            .unwrap();
    assert_eq!(
        leagues,
        [(
            "MotoGP".to_string(),
            "sport".to_string(),
            json!({"thesportsdb": "lg-46"})
        )]
    );
    let events: Vec<String> =
        sqlx::query_scalar("SELECT title FROM tv_episodes ORDER BY episode_sort_order")
            .fetch_all(&server.pool)
            .await
            .unwrap();
    assert_eq!(events, ["MotoGP 2025 Round 1", "MotoGP 2025 Round 2"]);
    let loading: Vec<bool> = sqlx::query_scalar(
        "SELECT payload->>'league_id' = (SELECT id::text FROM tv_shows)
         FROM job_status WHERE job_type = 'sports_league_enrich'",
    )
    .fetch_all(&server.pool)
    .await
    .unwrap();
    assert_eq!(loading, [true], "its events are fetched, once");
}

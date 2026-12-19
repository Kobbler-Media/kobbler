//! Episode and book wants stay in step with Kobload the way movie wants do: a
//! wanted episode without a file always has a want out, an unwant or a lost
//! file updates the season's pattern (or the event's), and a pattern nothing
//! wants is dropped.

use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::book_want_check::BookWantCheckHandler;
use kobbler_jobs::handlers::episode_want_check::EpisodeWantCheckHandler;
use kobbler_jobs::handlers::media_root_delete::MediaRootDeleteHandler;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

struct Season {
    show: Uuid,
    id: Uuid,
    episodes: Vec<Uuid>,
}

async fn season(server: &TestServer, sport: bool, statuses: &[(&str, bool)]) -> Season {
    let show = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_shows (id, title, year, content_category) VALUES ($1, $2, 2026, $3)",
    )
    .bind(show)
    .bind(format!("Show {show}"))
    .bind(if sport { "sport" } else { "tv" })
    .execute(&server.pool)
    .await
    .unwrap();
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order) VALUES ($1, $2, '1', 1)",
    )
    .bind(id)
    .bind(show)
    .execute(&server.pool)
    .await
    .unwrap();
    let mut episodes = Vec::new();
    for (n, (status, with_file)) in statuses.iter().enumerate() {
        let episode = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, want_status, air_date)
             VALUES ($1, $2, $3, $4, $5, '2026-01-01')",
        )
        .bind(episode)
        .bind(id)
        .bind((n + 1).to_string())
        .bind(n as i32 + 1)
        .bind(*status)
        .execute(&server.pool)
        .await
        .unwrap();
        if *with_file {
            create_stub_episode_file(&server.pool, episode).await;
        }
        episodes.push(episode);
    }
    Season { show, id, episodes }
}

fn pattern(source_id: Uuid, source_type: &str) -> Value {
    json!({
        "id": Uuid::now_v7(), "source_system": "kobbler", "source_id": source_id.to_string(),
        "callback_url": "http://kobbler", "patterns": [], "match_mode": "fuzzy",
        "status": "active", "metadata": { "source_type": source_type },
        "created_at": "2026-10-01T00:00:00Z", "updated_at": "2026-10-01T00:00:00Z",
    })
}

async fn rig(patterns: Vec<Value>) -> (TestServer, MockServer) {
    let kobload = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/watch"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "items": patterns, "next_cursor": null })),
        )
        .mount(&kobload)
        .await;
    let server = TestServer::start_api_only().await;
    configure_kobload_at(&server, &kobload.uri()).await;
    (server, kobload)
}

/// (episode ids asked for, refresh only) of each pending want job for the season.
async fn wants(server: &TestServer, job_type: &str, season_id: Uuid) -> Vec<(Vec<Uuid>, bool)> {
    let payloads: Vec<Value> = sqlx::query_scalar(
        "SELECT payload FROM job_status
         WHERE job_type = $1 AND status = 'pending' AND payload->>'season_id' = $2
         ORDER BY created_at",
    )
    .bind(job_type)
    .bind(season_id.to_string())
    .fetch_all(&server.pool)
    .await
    .unwrap();
    payloads
        .into_iter()
        .map(|p| {
            let mut ids: Vec<Uuid> = p["episode_ids"]
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_str()?.parse().ok()).collect())
                .unwrap_or_default();
            ids.sort();
            (ids, p["refresh_only"].as_bool().unwrap_or(false))
        })
        .collect()
}

async fn dropped_since(server: &TestServer, tip: u64, sources: &[Uuid]) -> Vec<Uuid> {
    let mut ids: Vec<Uuid> = kobload_jobs_of_type_since(server, tip, "watch_pattern_delete")
        .await
        .into_iter()
        .filter_map(|job| job["source_id"].as_str()?.parse().ok())
        .filter(|id| sources.contains(id))
        .collect();
    ids.sort();
    ids
}

async fn status(server: &TestServer, episode: Uuid) -> String {
    sqlx::query_scalar("SELECT want_status FROM tv_episodes WHERE id = $1")
        .bind(episode)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn check(server: &TestServer) {
    EpisodeWantCheckHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.nats_publisher.clone(),
    )
    .execute(
        Uuid::now_v7(),
        json!({}),
        tokio_util::sync::CancellationToken::new(),
    )
    .await
    .unwrap();
}

fn sorted(mut ids: Vec<Uuid>) -> Vec<Uuid> {
    ids.sort();
    ids
}

#[tokio::test]
async fn the_check_leaves_episodes_kobload_is_watching() {
    let (server, kobload) = rig(Vec::new()).await;
    let watched = season(&server, false, &[("watching", false), ("wanted", false)]).await;
    let event = season(&server, true, &[("watching", false)]).await;
    kobload.reset().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/watch"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "items": [pattern(watched.id, "tv_season"), pattern(event.episodes[0], "sport_event")],
            "next_cursor": null,
        })))
        .mount(&kobload)
        .await;

    check(&server).await;

    assert_eq!(
        wants(&server, "tv_want", watched.id).await,
        vec![(vec![watched.episodes[1]], false)]
    );
    assert!(wants(&server, "sports_want", event.id).await.is_empty());
}

#[tokio::test]
async fn the_check_resends_every_wanted_episode_without_a_file() {
    let (server, _kobload) = rig(Vec::new()).await;
    let tv = season(
        &server,
        false,
        &[
            ("watching", false),
            ("search_failed", false),
            ("imported", true),
            ("none", false),
        ],
    )
    .await;
    let sport = season(&server, true, &[("downloading", false), ("none", false)]).await;

    check(&server).await;
    check(&server).await;

    assert_eq!(
        wants(&server, "tv_want", tv.id).await,
        vec![(sorted(tv.episodes[..2].to_vec()), false)]
    );
    assert_eq!(
        wants(&server, "sports_want", sport.id).await,
        vec![(vec![sport.episodes[0]], false)]
    );
}

#[tokio::test]
async fn the_check_drops_patterns_nothing_wants_and_settles_what_kobload_dropped() {
    let done = Uuid::now_v7();
    let mut patterns = Vec::new();
    let (server, kobload) = rig(Vec::new()).await;
    let finished = season(&server, false, &[("none", true), ("imported", false)]).await;
    let upgrading = season(&server, false, &[("imported", true)]).await;
    let sport = season(&server, true, &[("none", true), ("imported", true)]).await;
    let orphaned = season(&server, false, &[("downloading", true)]).await;
    patterns.push(pattern(finished.id, "tv_season"));
    patterns.push(pattern(upgrading.id, "tv_season"));
    for event in &sport.episodes {
        patterns.push(pattern(*event, "sport_event"));
    }
    patterns.push(pattern(done, "tv_season"));
    kobload.reset().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/watch"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "items": patterns, "next_cursor": null })),
        )
        .mount(&kobload)
        .await;

    let tip = stream_tip(&server).await;
    check(&server).await;

    let sources = [
        finished.id,
        upgrading.id,
        sport.episodes[0],
        sport.episodes[1],
    ];
    assert_eq!(
        dropped_since(&server, tip, &sources).await,
        sorted(vec![finished.id, sport.episodes[0]])
    );
    assert_eq!(status(&server, finished.episodes[1]).await, "none");
    assert_eq!(status(&server, orphaned.episodes[0]).await, "none");
    assert_eq!(status(&server, upgrading.episodes[0]).await, "imported");
}

async fn delete_episode_file(server: &TestServer, episode: Uuid) {
    let file: Uuid = sqlx::query_scalar(
        "SELECT episode_file_id FROM tv_episode_file_episodes WHERE episode_id = $1",
    )
    .bind(episode)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    server
        .admin_client()
        .delete(&format!("/api/v1/admin/tv/episodes/{episode}/files/{file}"))
        .await
        .assert_success();
}

#[tokio::test]
async fn losing_the_file_of_a_wanted_episode_wants_it_again() {
    let (server, _kobload) = rig(Vec::new()).await;
    for (sport, job) in [(false, "tv_want"), (true, "sports_want")] {
        let s = season(&server, sport, &[("watching", true), ("imported", true)]).await;

        delete_episode_file(&server, s.episodes[0]).await;

        assert_eq!(status(&server, s.episodes[0]).await, "wanted", "{job}");
        assert_eq!(
            wants(&server, job, s.id).await,
            vec![(vec![s.episodes[0]], false)],
            "{job}"
        );
    }
}

#[tokio::test]
async fn losing_the_file_of_a_finished_episode_ends_its_watch() {
    let (server, _kobload) = rig(Vec::new()).await;
    let alone = season(&server, false, &[("imported", true)]).await;
    let shared = season(&server, false, &[("imported", true), ("imported", true)]).await;
    let event = season(&server, true, &[("imported", true)]).await;
    let tip = stream_tip(&server).await;

    for episode in [alone.episodes[0], shared.episodes[0], event.episodes[0]] {
        delete_episode_file(&server, episode).await;
        assert_eq!(status(&server, episode).await, "none");
    }

    assert_eq!(
        dropped_since(&server, tip, &[alone.id, shared.id, event.episodes[0]]).await,
        sorted(vec![alone.id, event.episodes[0]])
    );
    assert_eq!(
        wants(&server, "tv_want", shared.id).await,
        vec![(vec![], true)]
    );
}

#[tokio::test]
async fn unwanting_updates_the_pattern_kobload_holds() {
    let (server, _kobload) = rig(Vec::new()).await;
    let keeps = season(&server, false, &[("watching", false), ("imported", true)]).await;
    let empties = season(&server, false, &[("watching", false), ("wanted", false)]).await;
    let event = season(&server, true, &[("watching", false)]).await;
    let league = season(&server, true, &[("watching", false), ("wanted", false)]).await;
    let show = season(&server, false, &[("watching", false)]).await;
    let tip = stream_tip(&server).await;

    for path in [
        format!("/api/v1/admin/tv/episodes/{}/want", keeps.episodes[0]),
        format!("/api/v1/admin/tv/seasons/{}/want", empties.id),
        format!("/api/v1/admin/sports/events/{}/want", event.episodes[0]),
        format!(
            "/api/v1/admin/sports/leagues/{}/want-all-missing",
            league.show
        ),
        format!("/api/v1/admin/tv/shows/{}/want-all-missing", show.show),
    ] {
        server.admin_client().delete(&path).await.assert_success();
    }

    assert_eq!(
        wants(&server, "tv_want", keeps.id).await,
        vec![(vec![], true)]
    );
    let sources = [
        keeps.id,
        empties.id,
        event.episodes[0],
        league.episodes[0],
        league.episodes[1],
        show.id,
    ];
    assert_eq!(
        dropped_since(&server, tip, &sources).await,
        sorted(vec![
            empties.id,
            event.episodes[0],
            league.episodes[0],
            league.episodes[1],
            show.id
        ])
    );
}

async fn bulk(server: &TestServer, action: &str, episodes: &[Uuid]) {
    server
        .admin_client()
        .post_json(
            "/api/v1/admin/tv/episodes/bulk",
            &json!({ "episode_ids": episodes, "action": action }),
        )
        .await
        .assert_ok();
}

#[tokio::test]
async fn unwanting_chosen_episodes_updates_the_pattern_kobload_holds() {
    let (server, _kobload) = rig(Vec::new()).await;
    let keeps = season(&server, false, &[("watching", false), ("watching", false)]).await;
    let empties = season(&server, false, &[("watching", false), ("wanted", false)]).await;
    let tip = stream_tip(&server).await;

    bulk(
        &server,
        "unwant",
        &[keeps.episodes[0], empties.episodes[0], empties.episodes[1]],
    )
    .await;

    assert_eq!(
        wants(&server, "tv_want", keeps.id).await,
        vec![(vec![keeps.episodes[1]], false)]
    );
    assert_eq!(
        dropped_since(&server, tip, &[keeps.id, empties.id]).await,
        vec![empties.id]
    );
}

#[tokio::test]
async fn deleting_the_files_of_chosen_episodes_updates_the_pattern_kobload_holds() {
    let (server, _kobload) = rig(Vec::new()).await;
    let upgrading = season(&server, false, &[("watching", true), ("imported", true)]).await;
    let finished = season(&server, false, &[("imported", true)]).await;
    let tip = stream_tip(&server).await;

    bulk(
        &server,
        "delete_files",
        &[upgrading.episodes[0], finished.episodes[0]],
    )
    .await;

    assert_eq!(
        wants(&server, "tv_want", upgrading.id).await,
        vec![(vec![upgrading.episodes[0]], false)]
    );
    assert_eq!(
        dropped_since(&server, tip, &[upgrading.id, finished.id]).await,
        vec![finished.id]
    );
}

#[tokio::test]
async fn deleting_a_title_drops_every_pattern_it_had() {
    let (server, _kobload) = rig(Vec::new()).await;
    let wanted = [("watching", false), ("wanted", false)];
    let show = season(&server, false, &wanted).await;
    let picked = season(&server, false, &wanted).await;
    let one_season = season(&server, false, &wanted).await;
    let league = season(&server, true, &wanted).await;
    let (film, picked_film) = (wanted_movie(&server).await, wanted_movie(&server).await);
    let tip = stream_tip(&server).await;

    for path in [
        format!("/api/v1/admin/tv/shows/{}", show.show),
        format!("/api/v1/admin/tv/seasons/{}", one_season.id),
        format!("/api/v1/admin/sports/leagues/{}", league.show),
        format!("/api/v1/admin/movies/{film}"),
    ] {
        server.admin_client().delete(&path).await.assert_success();
    }
    for (kind, id) in [("show", picked.show), ("movie", picked_film)] {
        server
            .admin_client()
            .post_json(
                "/api/v1/admin/library/bulk-delete",
                &json!({ "kind": kind, "ids": [id], "delete_files": false }),
            )
            .await
            .assert_ok();
    }

    let sources = vec![
        show.id,
        picked.id,
        one_season.id,
        league.episodes[0],
        league.episodes[1],
        film,
        picked_film,
    ];
    assert_eq!(
        dropped_since(&server, tip, &sources).await,
        sorted(sources.clone())
    );
}

#[tokio::test]
async fn deleting_episodes_leaves_kobload_only_what_the_season_still_wants() {
    let (server, _kobload) = rig(Vec::new()).await;
    let wanted = [("watching", false), ("watching", false)];
    let single = season(&server, false, &wanted).await;
    let several = season(&server, false, &wanted).await;
    let emptied = season(&server, false, &wanted).await;
    let alone = season(&server, false, &[("watching", false)]).await;
    let event = season(&server, true, &wanted).await;
    let tip = stream_tip(&server).await;

    for path in [
        format!("/api/v1/admin/tv/episodes/{}", single.episodes[0]),
        format!("/api/v1/admin/tv/episodes/{}", alone.episodes[0]),
        format!("/api/v1/admin/sports/events/{}", event.episodes[0]),
    ] {
        server.admin_client().delete(&path).await.assert_success();
    }
    bulk(
        &server,
        "delete_episodes",
        &[
            several.episodes[0],
            emptied.episodes[0],
            emptied.episodes[1],
        ],
    )
    .await;

    for left in [&single, &several] {
        assert_eq!(
            wants(&server, "tv_want", left.id).await,
            vec![(vec![left.episodes[1]], false)]
        );
    }
    let sources = [
        single.id,
        several.id,
        emptied.id,
        alone.id,
        event.episodes[0],
        event.episodes[1],
    ];
    assert_eq!(
        dropped_since(&server, tip, &sources).await,
        sorted(vec![emptied.id, alone.id, event.episodes[0]])
    );
}

#[tokio::test]
async fn deleting_a_media_root_drops_the_patterns_of_what_was_in_it() {
    let (server, _kobload) = rig(Vec::new()).await;
    let tv = season(&server, false, &[("watching", false)]).await;
    let film = wanted_movie(&server).await;
    let (novel, _) = book(&server, "watching").await;
    let tip = stream_tip(&server).await;

    for (media_type, table, id) in [
        ("tv", "tv_shows", tv.show),
        ("movie", "movies", film),
        ("book", "books", novel),
    ] {
        let root = Uuid::now_v7();
        sqlx::query("INSERT INTO media_roots (id, path, name, media_type) VALUES ($1, $2, $3, $4)")
            .bind(root)
            .bind(format!("/nonexistent/{root}"))
            .bind(media_type)
            .bind(media_type)
            .execute(&server.pool)
            .await
            .unwrap();
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE {table} SET media_root_id = $1 WHERE id = $2"
        )))
        .bind(root)
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
        MediaRootDeleteHandler::new(
            server.pool.clone(),
            server.app_state.search.clone(),
            server.nats_publisher.clone(),
        )
        .execute(
            Uuid::now_v7(),
            json!({ "media_root_id": root }),
            tokio_util::sync::CancellationToken::new(),
        )
        .await
        .unwrap();
    }

    assert_eq!(
        dropped_since(&server, tip, &[tv.id, film]).await,
        sorted(vec![tv.id, film])
    );
    assert!(book_drops_since(&server, tip, novel).await > 0);
}

async fn wanted_movie(server: &TestServer) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, year, want_status) VALUES ($1, $2, 2026, 'watching')",
    )
    .bind(id)
    .bind(format!("Film {id}"))
    .execute(&server.pool)
    .await
    .unwrap();
    id
}

async fn book(server: &TestServer, want_status: &str) -> (Uuid, Uuid) {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO books (id, title, want_status, want_format) VALUES ($1, $2, $3, 'ebook')",
    )
    .bind(id)
    .bind(format!("Book {id}"))
    .bind(want_status)
    .execute(&server.pool)
    .await
    .unwrap();
    let file = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO book_files (id, book_id, file_path, format, size_bytes)
         VALUES ($1, $2, $3, 'epub', 1)",
    )
    .bind(file)
    .bind(id)
    .bind(format!("/nonexistent/{file}.epub"))
    .execute(&server.pool)
    .await
    .unwrap();
    (id, file)
}

async fn book_status(server: &TestServer, id: Uuid) -> String {
    sqlx::query_scalar("SELECT want_status FROM books WHERE id = $1")
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn book_wants(server: &TestServer, id: Uuid) -> i64 {
    sqlx::query_scalar(
        "SELECT COUNT(*) FROM job_status
         WHERE job_type = 'book_want' AND status = 'pending' AND payload->>'book_id' = $1",
    )
    .bind(id.to_string())
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

async fn book_drops_since(server: &TestServer, tip: u64, book: Uuid) -> usize {
    kobload_jobs_of_type_since(server, tip, "watch_pattern_delete")
        .await
        .into_iter()
        .filter(|j| {
            j["source_id"]
                .as_str()
                .is_some_and(|s| s.starts_with(&book.to_string()))
        })
        .count()
}

#[tokio::test]
async fn losing_a_books_last_file_rewants_or_ends_its_watch() {
    let (server, _kobload) = rig(Vec::new()).await;
    let (wanted, wanted_file) = book(&server, "watching").await;
    let (acquired, acquired_file) = book(&server, "none").await;
    let tip = stream_tip(&server).await;

    for (id, file) in [(wanted, wanted_file), (acquired, acquired_file)] {
        server
            .admin_client()
            .delete(&format!("/api/v1/library/books/{id}/files/{file}"))
            .await
            .assert_success();
    }

    assert_eq!(book_status(&server, wanted).await, "wanted");
    assert_eq!(book_wants(&server, wanted).await, 1);
    assert_eq!(book_drops_since(&server, tip, wanted).await, 0);
    assert_eq!(book_status(&server, acquired).await, "none");
    assert_eq!(book_wants(&server, acquired).await, 0);
    assert!(book_drops_since(&server, tip, acquired).await > 0);
}

#[tokio::test]
async fn the_book_check_drops_patterns_nothing_wants() {
    let unwanted = Uuid::now_v7();
    let acquired = Uuid::now_v7();
    let (server, _kobload) = rig(vec![
        pattern(unwanted, "book"),
        json!({
            "id": Uuid::now_v7(), "source_system": "kobbler", "source_id": format!("{acquired}:ebook"),
            "callback_url": "http://kobbler", "patterns": [], "match_mode": "fuzzy", "status": "active",
            "created_at": "2026-10-01T00:00:00Z", "updated_at": "2026-10-01T00:00:00Z",
        }),
    ])
    .await;
    for (id, status) in [(unwanted, "none"), (acquired, "none")] {
        sqlx::query(
            "INSERT INTO books (id, title, want_status, want_format) VALUES ($1, $2, $3, 'ebook')",
        )
        .bind(id)
        .bind(format!("Book {id}"))
        .bind(status)
        .execute(&server.pool)
        .await
        .unwrap();
    }
    sqlx::query("INSERT INTO book_files (id, book_id, file_path, format, size_bytes) VALUES ($1, $2, '/x.epub', 'epub', 1)")
        .bind(Uuid::now_v7())
        .bind(acquired)
        .execute(&server.pool)
        .await
        .unwrap();

    let tip = stream_tip(&server).await;
    BookWantCheckHandler::new(
        server.pool.clone(),
        server.runtime_config.clone(),
        server.nats_publisher.clone(),
    )
    .execute(
        Uuid::now_v7(),
        json!({}),
        tokio_util::sync::CancellationToken::new(),
    )
    .await
    .unwrap();

    assert_eq!(book_drops_since(&server, tip, unwanted).await, 1);
    assert_eq!(book_drops_since(&server, tip, acquired).await, 0);
}

//! Kobbler's movie wants and Kobload's patterns stay in step: a wanted film
//! with no file always has a want out, and an upgrade watch never outlives
//! the file it was measured against.

use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::movie_want_check::MovieWantCheckHandler;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const ACTIVE: [&str; 5] = [
    "wanted",
    "searching",
    "downloading",
    "watching",
    "search_failed",
];

async fn movie(server: &TestServer, want_status: &str, with_file: bool) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, year, release_date, want_status)
         VALUES ($1, $2, 2026, '2026-07-31', $3)",
    )
    .bind(id)
    .bind(format!("Film {want_status} {with_file} {id}"))
    .bind(want_status)
    .execute(&server.pool)
    .await
    .unwrap();
    if with_file {
        add_file(server, id).await;
    }
    id
}

async fn add_file(server: &TestServer, movie_id: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movie_files (id, movie_id, file_path, format, available)
         VALUES ($1, $2, $3, 'mkv', true)",
    )
    .bind(id)
    .bind(movie_id)
    .bind(format!("/nonexistent/{id}.mkv"))
    .execute(&server.pool)
    .await
    .unwrap();
    id
}

fn pattern(source_id: Uuid) -> Value {
    json!({
        "id": Uuid::now_v7(), "source_system": "kobbler", "source_id": source_id.to_string(),
        "callback_url": "http://kobbler", "patterns": [], "match_mode": "fuzzy",
        "status": "active", "metadata": { "source_type": "movie" },
        "created_at": "2026-10-01T00:00:00Z", "updated_at": "2026-10-01T00:00:00Z",
    })
}

async fn rig() -> (TestServer, MockServer) {
    let kobload = MockServer::start().await;
    let server = TestServer::start_api_only().await;
    configure_kobload_at(&server, &kobload.uri()).await;
    (server, kobload)
}

async fn kobload_holds(kobload: &MockServer, movies: &[Uuid]) {
    Mock::given(method("GET"))
        .and(path("/api/v1/watch"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "items": movies.iter().map(|m| pattern(*m)).collect::<Vec<_>>(),
            "next_cursor": null,
        })))
        .mount(kobload)
        .await;
}

async fn want_status(server: &TestServer, id: Uuid) -> String {
    sqlx::query_scalar("SELECT want_status FROM movies WHERE id = $1")
        .bind(id)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn wants_queued(server: &TestServer, id: Uuid) -> usize {
    sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM job_status
         WHERE job_type = 'movie_want' AND status = 'pending'
           AND payload->>'movie_id' = $1",
    )
    .bind(id.to_string())
    .fetch_one(&server.pool)
    .await
    .unwrap() as usize
}

/// The JOBS stream is shared by every test in the run, so only these films'.
async fn dropped_since(server: &TestServer, tip: u64, films: &[Uuid]) -> Vec<Uuid> {
    let mut ids: Vec<Uuid> = kobload_jobs_of_type_since(server, tip, "watch_pattern_delete")
        .await
        .into_iter()
        .filter_map(|job| job["source_id"].as_str()?.parse().ok())
        .filter(|id| films.contains(id))
        .collect();
    ids.sort();
    ids
}

async fn check(server: &TestServer) {
    MovieWantCheckHandler::new(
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

/// Without a pattern, or still waiting on its first answer, a wanted film
/// without a file is sent again; one Kobload is already watching is left be.
#[tokio::test]
async fn the_check_resends_every_wanted_film_kobload_is_not_watching() {
    let (server, kobload) = rig().await;
    let mut unwatched = Vec::new();
    for status in ACTIVE {
        unwatched.push(movie(&server, status, false).await);
    }
    let watched: Vec<(&str, Uuid, usize)> = vec![
        ("wanted", movie(&server, "wanted", false).await, 1),
        (
            "search_failed",
            movie(&server, "search_failed", false).await,
            1,
        ),
        ("watching", movie(&server, "watching", false).await, 0),
        ("downloading", movie(&server, "downloading", false).await, 0),
    ];
    let owned = movie(&server, "wanted", true).await;
    let unwanted = movie(&server, "none", false).await;
    kobload_holds(&kobload, &watched.iter().map(|w| w.1).collect::<Vec<_>>()).await;

    check(&server).await;
    check(&server).await;

    for (status, id) in ACTIVE.iter().zip(&unwatched) {
        assert_eq!(
            wants_queued(&server, *id).await,
            1,
            "{status} without a pattern"
        );
    }
    for (status, id, expected) in watched {
        assert_eq!(
            wants_queued(&server, id).await,
            expected,
            "{status} with a pattern"
        );
    }
    assert_eq!(wants_queued(&server, owned).await, 0);
    assert_eq!(wants_queued(&server, unwanted).await, 0);
}

/// Home release dates get announced while a film is already being looked for.
#[tokio::test]
async fn the_check_resends_a_film_whose_length_or_home_release_changed() {
    let (server, kobload) = rig().await;
    let mut films = Vec::new();
    let mut patterns = Vec::new();
    for (case, runtime, home, resent) in [
        ("as sent", 120, "2026-10-01", 0),
        ("new length", 125, "2026-10-01", 1),
        ("new home release", 120, "2026-11-01", 1),
    ] {
        let id = movie(&server, "watching", false).await;
        sqlx::query("UPDATE movies SET runtime = $2, release_dates = $3 WHERE id = $1")
            .bind(id)
            .bind(runtime)
            .bind(json!({ "US": { "digital": home } }))
            .execute(&server.pool)
            .await
            .unwrap();
        let mut sent = pattern(id);
        sent["media_want"] = json!({
            "kind": "movie", "title": "Film", "runtime_minutes": 120,
            "home_release_date": "2026-10-01",
        });
        patterns.push(sent);
        films.push((case, id, resent));
    }
    Mock::given(method("GET"))
        .and(path("/api/v1/watch"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "items": patterns, "next_cursor": null })),
        )
        .mount(&kobload)
        .await;

    check(&server).await;

    for (case, id, resent) in films {
        assert_eq!(wants_queued(&server, id).await, resent, "{case}");
    }
}

#[tokio::test]
async fn the_check_settles_films_kobload_stopped_watching() {
    let (server, kobload) = rig().await;
    let mut stale = Vec::new();
    for status in ["downloading", "watching", "searching", "search_failed"] {
        stale.push(movie(&server, status, true).await);
    }
    let upgrading = movie(&server, "watching", true).await;
    kobload_holds(&kobload, &[upgrading]).await;

    check(&server).await;

    for id in &stale {
        assert_eq!(want_status(&server, *id).await, "none");
    }
    assert_eq!(want_status(&server, upgrading).await, "watching");
}

#[tokio::test]
async fn the_check_drops_patterns_nothing_wants() {
    let (server, kobload) = rig().await;
    let unwanted = movie(&server, "none", true).await;
    let lost_upgrade = movie(&server, "imported", false).await;
    let upgrading = movie(&server, "imported", true).await;
    let wanted = movie(&server, "watching", false).await;
    let films = [unwanted, lost_upgrade, upgrading, wanted];
    kobload_holds(&kobload, &films).await;

    let tip = stream_tip(&server).await;
    check(&server).await;

    let mut expected = vec![unwanted, lost_upgrade];
    expected.sort();
    assert_eq!(dropped_since(&server, tip, &films).await, expected);
    assert_eq!(want_status(&server, lost_upgrade).await, "none");
}

#[tokio::test]
async fn deleting_the_last_file_of_a_wanted_film_wants_it_again() {
    let (server, _kobload) = rig().await;
    for status in ACTIVE {
        let id = movie(&server, status, false).await;
        let file = add_file(&server, id).await;
        let tip = stream_tip(&server).await;

        delete_file(&server, id, file).await;

        assert_eq!(want_status(&server, id).await, "wanted", "{status}");
        assert_eq!(wants_queued(&server, id).await, 1, "{status}");
        assert!(
            dropped_since(&server, tip, &[id]).await.is_empty(),
            "{status}"
        );
    }
}

#[tokio::test]
async fn deleting_the_last_file_of_an_unwanted_film_ends_its_upgrade_watch() {
    let (server, _kobload) = rig().await;
    for status in ["imported", "none"] {
        let id = movie(&server, status, false).await;
        let file = add_file(&server, id).await;
        let tip = stream_tip(&server).await;

        delete_file(&server, id, file).await;

        assert_eq!(want_status(&server, id).await, "none", "{status}");
        assert_eq!(wants_queued(&server, id).await, 0, "{status}");
        assert_eq!(
            dropped_since(&server, tip, &[id]).await,
            vec![id],
            "{status}"
        );
    }
}

#[tokio::test]
async fn deleting_one_of_two_files_changes_nothing() {
    let (server, _kobload) = rig().await;
    let id = movie(&server, "imported", true).await;
    let file = add_file(&server, id).await;
    let tip = stream_tip(&server).await;

    delete_file(&server, id, file).await;

    assert_eq!(want_status(&server, id).await, "imported");
    assert_eq!(wants_queued(&server, id).await, 0);
    assert!(dropped_since(&server, tip, &[id]).await.is_empty());
}

/// The upgrade watch belongs to the file Kobload delivered, not to one the person added.
#[tokio::test]
async fn deleting_the_download_beside_another_file_ends_its_upgrade_watch() {
    let (server, _kobload) = rig().await;
    for (other_is_download, status, dropped) in [(false, "none", 1), (true, "imported", 0)] {
        let id = movie(&server, "imported", false).await;
        let kept = add_file(&server, id).await;
        let download = add_file(&server, id).await;
        let downloads = if other_is_download {
            vec![kept, download]
        } else {
            vec![download]
        };
        sqlx::query("UPDATE movie_files SET source_type = 'kobload' WHERE id = ANY($1)")
            .bind(&downloads)
            .execute(&server.pool)
            .await
            .unwrap();
        let tip = stream_tip(&server).await;

        delete_file(&server, id, download).await;

        assert_eq!(want_status(&server, id).await, status);
        assert_eq!(dropped_since(&server, tip, &[id]).await.len(), dropped);
    }
}

#[tokio::test]
async fn unwanting_a_film_drops_its_pattern() {
    let (server, _kobload) = rig().await;
    let id = movie(&server, "watching", false).await;
    let tip = stream_tip(&server).await;

    server
        .admin_client()
        .delete(&format!("/api/v1/admin/movies/{id}/want"))
        .await
        .assert_success();

    assert_eq!(want_status(&server, id).await, "none");
    assert_eq!(dropped_since(&server, tip, &[id]).await, vec![id]);
}

async fn delete_file(server: &TestServer, movie_id: Uuid, file_id: Uuid) {
    server
        .admin_client()
        .delete(&format!("/api/v1/admin/movies/{movie_id}/files/{file_id}"))
        .await
        .assert_success();
}

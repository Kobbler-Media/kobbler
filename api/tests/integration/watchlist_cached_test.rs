//! A watchlisted show or film without a library file is downloaded ahead, and Up Next offers it
//! only once that copy is here.

use crate::common::debrid_rig::*;
use crate::common::debrid_upstream::UpstreamPlan;
use crate::common::*;
use crate::dashboard_test::{add_watchlist, mark_watched};
use crate::stream_ready_test::{days_ago, film, list, tmdb_with_film, watch_films};
use crate::up_next_cached_test::{
    aired_days_ago, cached_copy, queued, up_next, watch, with_kobload,
};
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::debrid_download_ahead::DebridDownloadAheadHandler;
use kobbler_jobs::handlers::movie_enrich::MovieEnrichHandler;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

async fn exec(server: &TestServer, sql: &'static str, id: Uuid) {
    sqlx::query(sql)
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();
}

async fn clear(server: &TestServer) {
    sqlx::query(
        "TRUNCATE tv_shows, movies, watchlist_items, up_next_dismissals, job_status,
                  debrid_stream_sessions, debrid_cache_files CASCADE",
    )
    .execute(&server.pool)
    .await
    .unwrap();
}

/// A show whose first episode aired that long ago, and that episode.
async fn show(server: &TestServer, aired: i32) -> (Uuid, Uuid) {
    let episodes = season_of(server, 2).await;
    aired_days_ago(server, episodes[0], aired).await;
    aired_days_ago(server, episodes[1], aired - 7).await;
    let show = sqlx::query_scalar(
        "SELECT s.show_id FROM tv_seasons s JOIN tv_episodes e ON e.season_id = s.id WHERE e.id = $1",
    )
    .bind(episodes[0])
    .fetch_one(&server.pool)
    .await
    .unwrap();
    (show, episodes[0])
}

async fn held(server: &TestServer) -> bool {
    sqlx::query_scalar("SELECT expires_at > NOW() + INTERVAL '13 days' FROM debrid_cache_files")
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn a_listed_show_is_fetched_and_shows_only_once_a_copy_is_here() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for (label, aired, listed, fetched) in [
        ("old show listed lately", 4000, 2, true),
        ("premiered lately, listed long ago", 3, 60, true),
        ("listed long ago", 4000, 60, false),
        ("not out yet", -20, 2, false),
    ] {
        clear(&server).await;
        let (show, first) = show(&server, aired).await;
        list(&server, "show", show, listed).await;
        assert!(up_next(&server).await.is_empty(), "{label}: no copy");
        watch(&server).await;
        let jobs = queued(&server).await;
        assert_eq!(jobs.len(), usize::from(fetched), "{label}");
        if !fetched {
            continue;
        }
        assert_eq!(jobs[0]["episode_id"], json!(first), "{label}");
        cached_copy(&server, "episode", first, "partial", false).await;
        assert!(up_next(&server).await.is_empty(), "{label}: partial copy");
        exec(
            &server,
            "UPDATE debrid_cache_files SET completed_at = NOW() WHERE $1 = $1",
            first,
        )
        .await;
        assert_eq!(up_next(&server).await, [first.to_string()], "{label}");
        watch(&server).await;
        assert!(held(&server).await, "{label}: may expire");
    }
}

#[tokio::test]
async fn a_listed_show_seen_only_in_stremio_is_fetched_from_where_it_got_to() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    let episodes = season_of(&server, 2).await;
    aired_days_ago(&server, episodes[0], 30).await;
    aired_days_ago(&server, episodes[1], 23).await;
    mark_watched(&server, episodes[0]).await;
    exec(
        &server,
        "UPDATE tv_watch_states SET source = 'stremio' WHERE episode_id = $1",
        episodes[0],
    )
    .await;
    let show = sqlx::query_scalar("SELECT id FROM tv_shows")
        .fetch_one(&server.pool)
        .await
        .unwrap();
    list(&server, "show", show, 1).await;
    sqlx::query("TRUNCATE job_status")
        .execute(&server.pool)
        .await
        .unwrap();
    watch(&server).await;
    assert_eq!(queued(&server).await[0]["episode_id"], json!(episodes[1]));
}

#[tokio::test]
async fn a_listed_film_is_fetched_and_shows_only_once_a_copy_is_here() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    const NOTHING: &str = "SELECT $1::uuid";
    for (label, out, listed, change, fetched) in [
        ("old film listed lately", 300, 2, NOTHING, true),
        ("out lately, listed long ago", 3, 60, NOTHING, true),
        ("listed long ago", 300, 60, NOTHING, false),
        ("not out yet", -5, 2, NOTHING, false),
        (
            "no date",
            0,
            2,
            "UPDATE movies SET release_date = NULL WHERE id = $1",
            true,
        ),
        (
            "nothing known about it yet",
            0,
            2,
            "UPDATE movies SET release_date = NULL, enriched_at = NULL WHERE id = $1",
            false,
        ),
        (
            "wanted, on its release day",
            0,
            2,
            "UPDATE movies SET want_status = 'wanted' WHERE id = $1",
            false,
        ),
        (
            "wanted, but it never arrived",
            2,
            2,
            "UPDATE movies SET want_status = 'wanted' WHERE id = $1",
            true,
        ),
        (
            "dismissed",
            3,
            2,
            "INSERT INTO up_next_dismissals (user_id, kind, target)
             SELECT id, 'movie', $1::uuid::text FROM users",
            false,
        ),
    ] {
        clear(&server).await;
        let movie = film(&server, "550", days_ago(out)).await;
        list(&server, "movie", movie, listed).await;
        exec(&server, change, movie).await;
        assert!(up_next(&server).await.is_empty(), "{label}: no copy");
        watch_films(&server).await;
        watch_films(&server).await;
        let jobs = queued(&server).await;
        assert_eq!(jobs.len(), usize::from(fetched), "{label}");
        if !fetched {
            continue;
        }
        assert_eq!(jobs[0]["movie_id"], json!(movie), "{label}");
        cached_copy(&server, "movie", movie, "partial", false).await;
        assert!(up_next(&server).await.is_empty(), "{label}: partial copy");
        exec(
            &server,
            "UPDATE debrid_cache_files SET completed_at = NOW() WHERE $1 = $1",
            movie,
        )
        .await;
        assert_eq!(up_next(&server).await, [movie.to_string()], "{label}");
        watch_films(&server).await;
        assert!(held(&server).await, "{label}: may expire");
    }
}

#[tokio::test]
async fn listing_a_title_fetches_it_at_once() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    let (show, first) = show(&server, 30).await;
    let movie = film(&server, "550", days_ago(30)).await;
    add_watchlist(&server, "show", show).await;
    assert_eq!(queued(&server).await[0]["episode_id"], json!(first));
    add_watchlist(&server, "movie", movie).await;
    assert_eq!(queued(&server).await[1]["movie_id"], json!(movie));
}

/// The cache holds what is being watched too, and a list can be longer than it.
#[tokio::test]
async fn a_listed_film_downloads_only_while_the_cache_has_room_to_spare() {
    for (label, used, downloads) in [("room", 0_i64, true), ("half full", 60, false)] {
        let rig = Rig::start(UpstreamPlan::new(noise(MB)), "film.mkv").await;
        rig.mount_search(json!([rig.option("film")])).await;
        let server = &rig.server;
        server
            .admin_client()
            .patch_json(
                "/api/v1/admin/config",
                &json!({ "debrid_cache_max_bytes": 100 * MB }),
            )
            .await
            .assert_ok();
        sqlx::query(
            "INSERT INTO debrid_cache_files (file_path, file_size, expires_at, filename)
             VALUES ('/cache/other/x.mkv', $1, NOW() + INTERVAL '1 day', 'x.mkv')",
        )
        .bind(used * MB as i64)
        .execute(&server.pool)
        .await
        .unwrap();
        let movie = film(server, "550", days_ago(30)).await;
        list(server, "movie", movie, 1).await;
        watch_films(server).await;
        server
            .process_pending_jobs(&DebridDownloadAheadHandler::new(server.app_state.clone()))
            .await;
        let shown: Vec<String> = up_next(server).await;
        assert_eq!(
            shown == [movie.to_string()],
            downloads,
            "{label}: {shown:?}"
        );
        let result: Value = sqlx::query_scalar(
            "SELECT result FROM job_status WHERE job_type = 'debrid_download_ahead'",
        )
        .fetch_one(&server.pool)
        .await
        .unwrap();
        assert_eq!(result["skipped"].is_null(), downloads, "{label}: {result}");
    }
}

/// One listed from Discover is a bare title until then, which a fake release would match.
#[tokio::test]
async fn enriching_a_film_looks_for_it_when_someone_listed_it() {
    let server = TestServer::start_api_only().await;
    let _tmdb = tmdb_with_film(&server, days_ago(3)).await;
    for listed in [false, true] {
        clear(&server).await;
        let movie = film(&server, "550", days_ago(3)).await;
        if listed {
            list(&server, "movie", movie, 1).await;
        }
        MovieEnrichHandler::new(
            server.pool.clone(),
            server.nats_publisher.clone(),
            "/tmp".to_string(),
            server.library_events.clone(),
            server.runtime_config.clone(),
        )
        .execute(
            Uuid::now_v7(),
            json!({ "movie_id": movie }),
            CancellationToken::new(),
        )
        .await
        .unwrap();
        let watches: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM job_status WHERE job_type = 'film_release_watch'",
        )
        .fetch_one(&server.pool)
        .await
        .unwrap();
        assert_eq!(watches, i64::from(listed), "listed: {listed}");
    }
}

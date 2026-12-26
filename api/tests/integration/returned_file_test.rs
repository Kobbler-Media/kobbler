//! A library file that disappears and comes back at the same path belongs to its
//! title again, and stops the search for a replacement.

use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::media_root_scan::MediaRootScanHandler;
use serde_json::json;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

struct Held {
    _dir: tempfile::TempDir,
    kind: &'static str,
    root: Uuid,
    entity: Uuid,
    /// What Kobload keys the want by: the film, or the episode's season.
    source: Uuid,
    file: Uuid,
    path: PathBuf,
}

async fn exec(server: &TestServer, sql: &'static str, ids: &[Uuid], text: &str) {
    let mut query = sqlx::query(sql);
    for id in ids {
        query = query.bind(*id);
    }
    query.bind(text).execute(&server.pool).await.unwrap();
}

async fn held(server: &TestServer, kind: &'static str) -> Held {
    let dir = tempfile::tempdir().unwrap();
    let (root, entity, file) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    let name = if kind == "movie" {
        "Film (2026).iso"
    } else {
        "Show - S01E01.mkv"
    };
    let path = dir.path().join(name);
    std::fs::write(&path, b"the original").unwrap();
    let path_text = path.to_string_lossy().into_owned();
    sqlx::query("INSERT INTO media_roots (id, name, path, media_type) VALUES ($1, $2, $3, $4)")
        .bind(root)
        .bind(format!("Root {root}"))
        .bind(dir.path().to_string_lossy().as_ref())
        .bind(if kind == "movie" { "movie" } else { "tv" })
        .execute(&server.pool)
        .await
        .unwrap();
    let source = if kind == "movie" {
        exec(
            server,
            "INSERT INTO movies (id, title, year) VALUES ($1, $2, 2026)",
            &[entity],
            "Film",
        )
        .await;
        exec(
            server,
            "INSERT INTO movie_files (id, movie_id, file_path, format) VALUES ($1, $2, $3, 'ISO')",
            &[file, entity],
            &path_text,
        )
        .await;
        entity
    } else {
        let (show, season) = (Uuid::now_v7(), Uuid::now_v7());
        exec(
            server,
            "INSERT INTO tv_shows (id, title, year) VALUES ($1, $2, 2026)",
            &[show],
            "Show",
        )
        .await;
        exec(
            server,
            "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order) VALUES ($1, $2, $3, 1)",
            &[season, show],
            "1",
        )
        .await;
        exec(
            server,
            "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, air_date)
             VALUES ($1, $2, $3, 1, '2026-01-01')",
            &[entity, season],
            "1",
        )
        .await;
        exec(
            server,
            "INSERT INTO tv_episode_files (id, file_path, format) VALUES ($1, $2, 'MKV')",
            &[file],
            &path_text,
        )
        .await;
        sqlx::query(
            "INSERT INTO tv_episode_file_episodes (episode_file_id, episode_id) VALUES ($1, $2)",
        )
        .bind(file)
        .bind(entity)
        .execute(&server.pool)
        .await
        .unwrap();
        season
    };
    let held = Held {
        _dir: dir,
        kind,
        root,
        entity,
        source,
        file,
        path,
    };
    scan(server, &held).await;
    assert_eq!(
        available(server, &held).await,
        Some(true),
        "{kind} starts in the library"
    );
    held
}

async fn scan(server: &TestServer, held: &Held) {
    // Directory times are compared loosely, so changes this close together would be missed.
    sqlx::query("DELETE FROM media_root_dir_mtimes WHERE media_root_id = $1")
        .bind(held.root)
        .execute(&server.pool)
        .await
        .unwrap();
    MediaRootScanHandler::new(
        server.pool.clone(),
        server.nats_publisher.clone(),
        server.search_backend_arc(),
        Arc::new(Semaphore::new(1)),
        server.runtime_config.clone(),
        Arc::new(AtomicBool::new(false)),
    )
    .execute(
        Uuid::now_v7(),
        json!({ "media_root_id": held.root }),
        CancellationToken::new(),
    )
    .await
    .unwrap();
}

/// Whether the title's file at this path can be played, or `None` when it has none.
async fn available(server: &TestServer, held: &Held) -> Option<bool> {
    let sql = if held.kind == "movie" {
        "SELECT available FROM movie_files WHERE movie_id = $1 AND file_path = $2"
    } else {
        "SELECT f.available FROM tv_episode_files f
         JOIN tv_episode_file_episodes e ON e.episode_file_id = f.id
         WHERE e.episode_id = $1 AND f.file_path = $2"
    };
    sqlx::query_scalar(sql)
        .bind(held.entity)
        .bind(held.path.to_string_lossy().as_ref())
        .fetch_optional(&server.pool)
        .await
        .unwrap()
}

async fn want_status(server: &TestServer, held: &Held) -> String {
    let sql = if held.kind == "movie" {
        "SELECT want_status FROM movies WHERE id = $1"
    } else {
        "SELECT want_status FROM tv_episodes WHERE id = $1"
    };
    sqlx::query_scalar(sql)
        .bind(held.entity)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

async fn replace(server: &TestServer, held: &Held) {
    server
        .admin_client()
        .post_json(
            &format!(
                "/api/v1/admin/library/{}/{}/replace",
                held.kind, held.entity
            ),
            &json!({ "file_id": held.file }),
        )
        .await
        .assert_success();
    assert!(!held.path.exists());
    assert_eq!(want_status(server, held).await, "wanted");
}

fn put_back(path: &Path) {
    std::fs::write(path, b"the original").unwrap();
}

#[tokio::test]
async fn a_replaced_file_that_is_put_back_ends_the_search_for_another() {
    let server = TestServer::start_api_only().await;
    for kind in ["movie", "tv_episode"] {
        for scanned_while_gone in [true, false] {
            let case = format!("{kind}, scanned while gone: {scanned_while_gone}");
            let held = held(&server, kind).await;
            replace(&server, &held).await;
            if scanned_while_gone {
                scan(&server, &held).await;
                assert_eq!(available(&server, &held).await, None, "{case}");
            }
            put_back(&held.path);
            let tip = stream_tip(&server).await;

            scan(&server, &held).await;

            assert_eq!(available(&server, &held).await, Some(true), "{case}");
            assert_eq!(want_status(&server, &held).await, "none", "{case}");
            let dropped = kobload_jobs_of_type_since(&server, tip, "watch_pattern_delete")
                .await
                .into_iter()
                .filter(|job| job["source_id"] == json!(held.source.to_string()))
                .count();
            assert_eq!(dropped, 1, "{case}");
        }
    }
}

#[tokio::test]
async fn a_replaced_file_that_stays_gone_is_still_searched_for() {
    let server = TestServer::start_api_only().await;
    for kind in ["movie", "tv_episode"] {
        let held = held(&server, kind).await;
        replace(&server, &held).await;

        // The scan record still says the file is there until a full walk misses it.
        scan(&server, &held).await;

        assert_eq!(available(&server, &held).await, None, "{kind}");
        assert_eq!(want_status(&server, &held).await, "wanted", "{kind}");
    }
}

#[tokio::test]
async fn a_file_missing_for_a_while_can_be_played_again_once_it_returns() {
    let server = TestServer::start_api_only().await;
    for kind in ["movie", "tv_episode"] {
        let held = held(&server, kind).await;
        std::fs::remove_file(&held.path).unwrap();
        scan(&server, &held).await;
        assert_eq!(available(&server, &held).await, Some(false), "{kind}");
        put_back(&held.path);

        scan(&server, &held).await;

        assert_eq!(available(&server, &held).await, Some(true), "{kind}");
    }
}

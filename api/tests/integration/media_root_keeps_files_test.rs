//! Adding, linking, scanning or moving media-root files never deletes the copy a
//! title already has: the person put both files there. Only a download kobbler
//! ingested itself may replace one (`file_replacement_test`).

use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::media_root_files::{self, MediaRootFileInput};
use kobbler_jobs::handlers::media_root_bulk_resolve::MediaRootBulkResolveHandler;
use kobbler_jobs::handlers::media_root_match::MediaRootMatchHandler;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use tempfile::TempDir;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::path_regex;
use wiremock::{Mock, MockServer, ResponseTemplate};

const FILES: &str = "/api/v1/admin/media-roots/files";

struct Title {
    server: TestServer,
    root: Uuid,
    dir: TempDir,
    media_type: &'static str,
    /// The movie, or the episode.
    entity: Uuid,
    provider_id: &'static str,
    title: &'static str,
    expected: Vec<PathBuf>,
}

impl Title {
    async fn new(media_type: &'static str) -> Self {
        let server = TestServer::start_api_only().await;
        let admin = server.admin_client();
        let dir = TempDir::new().unwrap();
        let resp = admin
            .post_json(
                "/api/v1/admin/media-roots",
                &json!({
                    "path": dir.path().to_string_lossy(),
                    "name": "Kept",
                    "media_type": media_type,
                    "auto_add": true,
                }),
            )
            .await;
        resp.assert_status(reqwest::StatusCode::CREATED);
        let root = id_of(&resp.json());
        let (entity, provider_id, title) = if media_type == "movie" {
            let movie: Value = admin
                .post_json(
                    "/api/v1/admin/movies",
                    &json!({"title": "Heat", "year": 1995, "identifiers": {"tmdb_id": "949"}}),
                )
                .await
                .json();
            (id_of(&movie), "949", "Heat")
        } else {
            let (show, _, episode) = create_show_season_episode(&server, "Severance").await;
            sqlx::query(
                "UPDATE tv_shows SET identifiers = '{\"tmdb_id\": \"95396\"}' WHERE id = $1",
            )
            .bind(show)
            .execute(&server.pool)
            .await
            .unwrap();
            (episode, "95396", "Severance")
        };
        let mut t = Self {
            server,
            root,
            dir,
            media_type,
            entity,
            provider_id,
            title,
            expected: vec![],
        };
        let original = t.write_file("original.mkv");
        let resp = t
            .server
            .admin_client()
            .post_json(
                &t.files_path(),
                &json!({"file_path": original.to_string_lossy(), "format": "mkv"}),
            )
            .await;
        assert!(resp.status.is_success(), "{}", resp.text());
        t.assert_all_kept("the original").await;
        t
    }

    fn files_path(&self) -> String {
        match self.media_type {
            "movie" => format!("/api/v1/admin/movies/{}/files", self.entity),
            _ => format!("/api/v1/admin/tv/episodes/{}/files", self.entity),
        }
    }

    fn write_file(&mut self, name: &str) -> PathBuf {
        let path = self.dir.path().join(name);
        std::fs::write(&path, name).unwrap();
        self.expected.push(path.clone());
        path
    }

    /// A scanned file for the same title, waiting with one candidate.
    async fn scanned(&mut self, name: &str, status: &str) -> Uuid {
        let path = self.write_file(name);
        let (id, _) = media_root_files::upsert_by_path(
            &self.server.pool,
            MediaRootFileInput {
                media_root_id: self.root,
                file_path: path.to_string_lossy().into_owned(),
                file_name: name.to_string(),
                file_size: Some(10),
                file_mtime: None,
                file_fingerprint: None,
            },
        )
        .await
        .unwrap();
        let mut interpretation = json!({
            "path": name,
            "success": true,
            "sidecar_ids": {"tmdb_id": self.provider_id},
        });
        if self.media_type == "movie" {
            interpretation["movie_title"] = json!(self.title);
            interpretation["movie_year"] = json!(1995);
        } else {
            interpretation["show_name"] = json!(self.title);
            interpretation["season"] = json!(1);
            interpretation["episodes"] = json!([1]);
        }
        media_root_files::set_interpreted(&self.server.pool, id, &interpretation)
            .await
            .unwrap();
        if status == "review" {
            media_root_files::set_review(&self.server.pool, id, &json!([self.candidate()]))
                .await
                .unwrap();
        }
        id
    }

    fn candidate(&self) -> Value {
        json!({
            "provider": "tmdb",
            "provider_id": self.provider_id,
            "title": self.title,
            "confidence": 0.97,
        })
    }

    async fn post(&self, path: &str, body: &Value) {
        let resp = self.server.admin_client().post_json(path, body).await;
        assert!(resp.status.is_success(), "{path}: {}", resp.text());
    }

    async fn bulk_resolve(&self, payload: Value) {
        let out = MediaRootBulkResolveHandler::new(
            self.server.pool.clone(),
            self.server.nats_publisher.clone(),
            self.server.search_backend_arc(),
            tokio::sync::broadcast::channel(16).0,
        )
        .execute(Uuid::now_v7(), payload, CancellationToken::new())
        .await
        .unwrap();
        assert_eq!(out["resolved"], 1, "{out}");
    }

    async fn run_match(&self) {
        let out = MediaRootMatchHandler::new(
            self.server.pool.clone(),
            self.server.nats_publisher.clone(),
            self.server.search_backend_arc(),
            tokio::sync::broadcast::channel(16).0,
        )
        .execute(
            Uuid::now_v7(),
            json!({"media_root_id": self.root}),
            CancellationToken::new(),
        )
        .await
        .unwrap();
        assert_eq!(out["added"], 1, "{out}");
    }

    /// Every file so far is on disk and linked to the title.
    async fn assert_all_kept(&self, after: &str) {
        let sql = match self.media_type {
            "movie" => "SELECT file_path FROM movie_files WHERE movie_id = $1",
            _ => {
                "SELECT f.file_path FROM tv_episode_files f
                 JOIN tv_episode_file_episodes l ON l.episode_file_id = f.id WHERE l.episode_id = $1"
            }
        };
        let linked: Vec<String> = sqlx::query_scalar(sql)
            .bind(self.entity)
            .fetch_all(&self.server.pool)
            .await
            .unwrap();
        for path in &self.expected {
            assert!(path.exists(), "{after}: {} left the disk", path.display());
            assert!(
                linked.iter().any(|l| Path::new(l) == path),
                "{after}: {} is no longer linked: {linked:?}",
                path.display()
            );
        }
    }
}

fn id_of(v: &Value) -> Uuid {
    v["id"].as_str().unwrap().parse().unwrap()
}

async fn mock_tmdb(server: &TestServer) -> MockServer {
    let mock = MockServer::start().await;
    sqlx::query(
        "UPDATE video_metadata_providers SET enabled = true,
         config = jsonb_build_object('api_key', 'k', 'base_url', $1::text)
         WHERE provider_type = 'tmdb'",
    )
    .bind(mock.uri())
    .execute(&server.pool)
    .await
    .unwrap();
    Mock::given(path_regex("/search/movie$"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "page": 1, "total_results": 1, "total_pages": 1,
            "results": [{"id": 949, "title": "Heat", "original_title": "Heat", "release_date": "1995-12-15"}],
        })))
        .mount(&mock)
        .await;
    Mock::given(path_regex("/search/tv$"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "page": 1, "total_results": 1, "total_pages": 1,
            "results": [{"id": 95396, "name": "Severance", "original_name": "Severance", "first_air_date": "2022-02-18"}],
        })))
        .mount(&mock)
        .await;
    Mock::given(path_regex("/movie/949$"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": 949, "title": "Heat", "release_date": "1995-12-15",
        })))
        .mount(&mock)
        .await;
    Mock::given(path_regex("/tv/95396$"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": 95396, "name": "Severance", "first_air_date": "2022-02-18", "seasons": [],
        })))
        .mount(&mock)
        .await;
    mock
}

async fn every_way_of_adding_keeps_the_copy_already_there(media_type: &'static str) {
    let mut t = Title::new(media_type).await;
    let _tmdb = mock_tmdb(&t.server).await;
    let entity_type = if media_type == "movie" {
        "movie"
    } else {
        "tv_episode"
    };

    let f = t.scanned("add.mkv", "review").await;
    t.post(&format!("{FILES}/{f}/add"), &json!({})).await;
    t.assert_all_kept("add").await;

    let f = t.scanned("link.mkv", "review").await;
    let link = json!({"entity_type": entity_type, "entity_id": t.entity});
    t.post(&format!("{FILES}/{f}/link"), &link).await;
    t.assert_all_kept("link").await;

    let f = t.scanned("bulk-link.mkv", "review").await;
    t.post(
        &format!("{FILES}/bulk-link"),
        &json!({"file_ids": [f], "entity_type": entity_type, "entity_id": t.entity}),
    )
    .await;
    t.assert_all_kept("bulk-link").await;

    let f = t.scanned("bulk-resolve.mkv", "review").await;
    t.bulk_resolve(json!({"file_ids": [f]})).await;
    t.assert_all_kept("bulk-resolve").await;

    let f = t.scanned("bulk-manual.mkv", "review").await;
    t.bulk_resolve(json!({"file_ids": [f], "candidate": t.candidate()}))
        .await;
    t.assert_all_kept("bulk-manual-resolve").await;

    let f = t.scanned("match-to-library.mkv", "review").await;
    t.bulk_resolve(json!({"file_ids": [f], "link_to_library": true}))
        .await;
    t.assert_all_kept("match-to-library").await;

    t.scanned("scan.mkv", "identified").await;
    t.run_match().await;
    t.assert_all_kept("scan with auto-add").await;

    let manual = t.write_file("manual.mkv");
    t.post(
        &t.files_path(),
        &json!({"file_path": manual.to_string_lossy(), "format": "mkv"}),
    )
    .await;
    t.assert_all_kept("add file by hand").await;
}

#[tokio::test]
async fn films_keep_every_copy() {
    every_way_of_adding_keeps_the_copy_already_there("movie").await;
}

#[tokio::test]
async fn episodes_keep_every_copy() {
    every_way_of_adding_keeps_the_copy_already_there("tv").await;
}

#[tokio::test]
async fn moving_a_file_to_another_episode_keeps_the_copy_there() {
    let mut t = Title::new("tv").await;
    let (_, _, other) = create_show_season_episode(&t.server, "Somewhere Else").await;
    let moved = t.write_file("moved.mkv");
    let resp = t
        .server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/tv/episodes/{other}/files"),
            &json!({"file_path": moved.to_string_lossy(), "format": "mkv"}),
        )
        .await;
    let file = id_of(&resp.json());
    t.post(
        &format!("/api/v1/admin/tv/episodes/{other}/files/{file}/move"),
        &json!({"target_episode_id": t.entity}),
    )
    .await;
    t.assert_all_kept("move").await;
}

/// "Identify as" on a film already in the library: its file goes to the film picked.
#[tokio::test]
async fn every_way_of_adding_takes_a_file_from_the_film_it_was_on() {
    let mut t = Title::new("movie").await;
    let _tmdb = mock_tmdb(&t.server).await;
    let resp = t
        .server
        .admin_client()
        .post_json("/api/v1/admin/movies", &json!({"title": "The Wrong Film"}))
        .await;
    let wrong = id_of(&resp.json());
    let link = json!({"entity_type": "movie", "entity_id": t.entity});

    for way in [
        "add",
        "link",
        "bulk-link",
        "group",
        "manual",
        "library",
        "scan",
    ] {
        let name = format!("wrong-{way}.mkv");
        let status = if way == "scan" {
            "identified"
        } else {
            "review"
        };
        let f = t.scanned(&name, status).await;
        t.post(
            &format!("/api/v1/admin/movies/{wrong}/files"),
            &json!({"file_path": t.dir.path().join(&name).to_string_lossy(), "format": "mkv"}),
        )
        .await;
        sqlx::query("DELETE FROM job_status WHERE job_type = 'search_index'")
            .execute(&t.server.pool)
            .await
            .unwrap();
        match way {
            "add" => t.post(&format!("{FILES}/{f}/add"), &json!({})).await,
            "link" => t.post(&format!("{FILES}/{f}/link"), &link).await,
            "bulk-link" => {
                let body = json!({"file_ids": [f], "entity_type": "movie", "entity_id": t.entity});
                t.post(&format!("{FILES}/bulk-link"), &body).await;
            }
            "group" => t.bulk_resolve(json!({"file_ids": [f]})).await,
            "manual" => {
                t.bulk_resolve(json!({"file_ids": [f], "candidate": t.candidate()}))
                    .await;
            }
            "library" => {
                t.bulk_resolve(json!({"file_ids": [f], "link_to_library": true}))
                    .await;
            }
            _ => t.run_match().await,
        }
        t.assert_all_kept(way).await;
        let reindexed: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM job_status
             WHERE job_type = 'search_index' AND payload->>'entity_id' = $1)",
        )
        .bind(wrong.to_string())
        .fetch_one(&t.server.pool)
        .await
        .unwrap();
        assert!(
            reindexed,
            "{way}: search still has the file on the old film"
        );
    }
}

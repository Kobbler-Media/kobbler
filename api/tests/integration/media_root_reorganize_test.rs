use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::media_root_files;
use kobbler_jobs::handlers::media_root_reorganize::MediaRootReorganizeHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tempfile::TempDir;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

// Two files can name the same target, and a file can already sit there. Reorganize must
// leave both where they are rather than rename one over the other.

struct Rig {
    server: TestServer,
    root: Uuid,
    dir: TempDir,
    movie: Uuid,
}

impl Rig {
    async fn new() -> Self {
        let server = TestServer::start_api_only().await;
        let dir = TempDir::new().unwrap();
        let resp = server
            .admin_client()
            .post_json(
                "/api/v1/admin/media-roots",
                &json!({
                    "path": dir.path().to_string_lossy(),
                    "name": "Movies",
                    "media_type": "movie",
                    "auto_add": true,
                }),
            )
            .await;
        resp.assert_status(StatusCode::CREATED);
        let root = resp.json::<Value>()["id"]
            .as_str()
            .unwrap()
            .parse()
            .unwrap();
        let movie = Uuid::new_v4();
        sqlx::query("INSERT INTO movies (id, title, year) VALUES ($1, 'Dune', 2021)")
            .bind(movie)
            .execute(&server.pool)
            .await
            .unwrap();
        Self {
            server,
            root,
            dir,
            movie,
        }
    }

    fn target(&self) -> PathBuf {
        self.dir.path().join("Dune (2021)").join("Dune (2021).mkv")
    }

    fn write(&self, path: &Path, body: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, body).unwrap();
    }

    async fn add(&self, name: &str, body: &str) -> PathBuf {
        let path = self.dir.path().join(name);
        self.write(&path, body);
        media_root_files::upsert_added(
            &self.server.pool,
            self.root,
            &path.to_string_lossy(),
            name,
            Some(body.len() as i64),
            "movie",
            self.movie,
        )
        .await
        .unwrap();
        path
    }

    async fn reorganize(&self, dry_run: bool) -> Value {
        MediaRootReorganizeHandler::new(self.server.pool.clone(), Arc::new(Semaphore::new(1)))
            .execute(
                Uuid::now_v7(),
                json!({ "media_root_id": self.root, "dry_run": dry_run }),
                CancellationToken::new(),
            )
            .await
            .unwrap()
    }

    async fn recorded_paths(&self) -> Vec<String> {
        let mut paths: Vec<String> =
            sqlx::query_scalar("SELECT file_path FROM media_root_files WHERE media_root_id = $1")
                .bind(self.root)
                .fetch_all(&self.server.pool)
                .await
                .unwrap();
        paths.sort();
        paths
    }
}

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap()
}

#[tokio::test]
async fn two_files_for_one_name_keep_both() {
    let rig = Rig::new().await;
    let a = rig.add("a.mkv", "first").await;
    let b = rig.add("b.mkv", "second").await;

    let result = rig.reorganize(false).await;

    assert_eq!(result["renamed"], 1, "{result}");
    assert_eq!(result["collisions"], 1, "{result}");
    let left = if a.exists() { &a } else { &b };
    assert!(!(a.exists() && b.exists()), "neither was renamed");
    let mut contents = vec![read(&rig.target()), read(left)];
    contents.sort();
    assert_eq!(contents, ["first", "second"]);

    let target = rig.target().to_string_lossy().to_string();
    let mut expected = vec![target.clone(), left.to_string_lossy().to_string()];
    expected.sort();
    assert_eq!(rig.recorded_paths().await, expected);
    assert_eq!(result["collided"][0]["to"], json!(target), "{result}");
}

#[tokio::test]
async fn a_file_already_at_the_target_is_never_overwritten() {
    let rig = Rig::new().await;
    rig.write(&rig.target(), "already here");
    let a = rig.add("a.mkv", "incoming").await;

    let result = rig.reorganize(false).await;

    assert_eq!(read(&rig.target()), "already here");
    assert_eq!(read(&a), "incoming");
    assert_eq!(result["renamed"], 0, "{result}");
    assert_eq!(result["collisions"], 1, "{result}");
    assert_eq!(
        result["collided"][0]["from"],
        json!(a.to_string_lossy()),
        "{result}"
    );
}

#[tokio::test]
async fn a_preview_reports_the_collision_it_would_skip() {
    let rig = Rig::new().await;
    let a = rig.add("a.mkv", "first").await;
    let b = rig.add("b.mkv", "second").await;

    let result = rig.reorganize(true).await;

    assert_eq!(result["renamed"], 1, "{result}");
    assert_eq!(result["collisions"], 1, "{result}");
    assert_eq!(result["changes"].as_array().unwrap().len(), 1, "{result}");
    assert!(a.exists() && b.exists());
    assert!(!rig.target().exists());
}

#[tokio::test]
async fn a_renamed_file_still_plays_from_its_title() {
    let rig = Rig::new().await;
    let a = rig.add("a.mkv", "film").await;
    sqlx::query(
        "INSERT INTO movie_files (id, movie_id, file_path, format, available) VALUES ($1, $2, $3, 'MKV', TRUE)",
    )
    .bind(Uuid::now_v7())
    .bind(rig.movie)
    .bind(a.to_string_lossy().to_string())
    .execute(&rig.server.pool)
    .await
    .unwrap();

    let result = rig.reorganize(false).await;

    assert_eq!(result["renamed"], 1, "{result}");
    let played: String =
        sqlx::query_scalar("SELECT file_path FROM movie_files WHERE movie_id = $1")
            .bind(rig.movie)
            .fetch_one(&rig.server.pool)
            .await
            .unwrap();
    assert_eq!(played, rig.target().to_string_lossy());
}

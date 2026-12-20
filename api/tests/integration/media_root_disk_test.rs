//! Looking inside files waiting to be sorted, and deleting or moving them on disk.

use crate::common::*;
use kobbler_db::repositories::media_root_files::{self, MediaRootFileInput};
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use tempfile::TempDir;
use uuid::Uuid;

const FILES: &str = "/api/v1/admin/media-roots/files";

struct Root {
    server: TestServer,
    id: Uuid,
    dir: TempDir,
}

impl Root {
    async fn new() -> Self {
        let server = TestServer::start_api_only().await;
        let dir = TempDir::new().unwrap();
        let resp = server
            .admin_client()
            .post_json(
                "/api/v1/admin/media-roots",
                &json!({
                    "path": dir.path().to_string_lossy(),
                    "name": "Disk",
                    "media_type": "movie",
                    "auto_add": false,
                }),
            )
            .await;
        resp.assert_status(StatusCode::CREATED);
        let id = resp.json::<Value>()["id"]
            .as_str()
            .unwrap()
            .parse()
            .unwrap();
        Self { server, id, dir }
    }

    fn path(&self, relative: &str) -> PathBuf {
        self.dir.path().join(relative)
    }

    /// A row for the path, whatever is there.
    async fn row(&self, path: &Path) -> Uuid {
        let (id, _) = media_root_files::upsert_by_path(
            &self.server.pool,
            MediaRootFileInput {
                media_root_id: self.id,
                file_path: path.to_string_lossy().into_owned(),
                file_name: path.file_name().unwrap().to_string_lossy().into_owned(),
                file_size: Some(3),
                file_mtime: None,
                file_fingerprint: None,
            },
        )
        .await
        .unwrap();
        id
    }

    async fn file(&self, relative: &str) -> Uuid {
        let path = self.path(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, relative).unwrap();
        self.row(&path).await
    }

    async fn stored_path(&self, id: Uuid) -> Option<PathBuf> {
        media_root_files::get_by_id(&self.server.pool, id)
            .await
            .unwrap()
            .map(|f| f.file_path.into())
    }

    async fn post(&self, action: &str, body: Value) -> Value {
        let resp = self
            .server
            .admin_client()
            .post_json(&format!("{FILES}/{action}"), &body)
            .await;
        resp.assert_ok();
        resp.json()
    }
}

fn failed_ids(body: &Value) -> Vec<Uuid> {
    body["failed"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| {
            assert!(!f["error"].as_str().unwrap().is_empty());
            f["id"].as_str().unwrap().parse().unwrap()
        })
        .collect()
}

#[tokio::test]
async fn deleting_takes_the_file_and_its_row() {
    let root = Root::new().await;
    let gone = root.file("dump/a.mkv").await;
    let already_gone = root.row(&root.path("dump/vanished.mkv")).await;
    let kept = root.file("dump/b.mkv").await;

    let body = root
        .post("bulk-delete", json!({"file_ids": [gone, already_gone]}))
        .await;

    assert_eq!(body, json!({"deleted": 2, "failed": []}));
    assert!(!root.path("dump/a.mkv").exists());
    assert_eq!(root.stored_path(gone).await, None);
    assert_eq!(root.stored_path(already_gone).await, None);
    assert!(root.path("dump/b.mkv").exists());
    assert!(root.stored_path(kept).await.is_some());
}

#[tokio::test]
async fn moving_renames_the_file_and_keeps_its_match() {
    let root = Root::new().await;
    let nested = root.file("dump/a.mkv").await;
    let top = root.file("b.mkv").await;
    let candidates = json!([{"title": "Heat", "provider_id": "949"}]);
    media_root_files::set_review(&root.server.pool, nested, &candidates)
        .await
        .unwrap();

    let body = root
        .post(
            "bulk-move",
            json!({"file_ids": [nested, top], "directory": "Films/Heat (1995)"}),
        )
        .await;
    assert_eq!(body, json!({"moved": 2, "failed": []}));
    for (id, old, new) in [
        (nested, "dump/a.mkv", "Films/Heat (1995)/a.mkv"),
        (top, "b.mkv", "Films/Heat (1995)/b.mkv"),
    ] {
        assert!(!root.path(old).exists());
        assert_eq!(std::fs::read_to_string(root.path(new)).unwrap(), old);
        assert_eq!(root.stored_path(id).await, Some(root.path(new)));
    }
    let row = media_root_files::get_by_id(&root.server.pool, nested)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(row.match_status, "review");
    assert_eq!(row.match_candidates, Some(candidates));

    root.post("bulk-move", json!({"file_ids": [top], "directory": ""}))
        .await;
    assert!(root.path("b.mkv").exists(), "an empty folder is the top");
}

#[tokio::test]
async fn moving_never_overwrites() {
    let root = Root::new().await;
    let file = root.file("dump/a.mkv").await;
    root.file("Films/a.mkv").await;
    std::fs::write(root.path("Films/unscanned.mkv"), "theirs").unwrap();
    let unscanned = root.file("dump/unscanned.mkv").await;

    let body = root
        .post(
            "bulk-move",
            json!({"file_ids": [file, unscanned], "directory": "Films"}),
        )
        .await;

    assert_eq!(body["moved"], 0, "{body}");
    assert_eq!(failed_ids(&body), [file, unscanned]);
    for (path, text) in [
        ("dump/a.mkv", "dump/a.mkv"),
        ("Films/a.mkv", "Films/a.mkv"),
        ("Films/unscanned.mkv", "theirs"),
        ("dump/unscanned.mkv", "dump/unscanned.mkv"),
    ] {
        assert_eq!(std::fs::read_to_string(root.path(path)).unwrap(), text);
    }
    assert_eq!(
        root.stored_path(file).await,
        Some(root.path("dump/a.mkv")),
        "a failed move leaves the row where the file is"
    );
}

#[tokio::test]
async fn files_of_a_title_are_refused() {
    let root = Root::new().await;
    let added = root.file("added.mkv").await;
    media_root_files::set_added(&root.server.pool, added, "movie", Uuid::now_v7())
        .await
        .unwrap();
    let played = root.file("played.mkv").await;
    sqlx::query(
        "WITH m AS (INSERT INTO movies (id, title) VALUES ($1, 'Heat') RETURNING id)
         INSERT INTO movie_files (id, movie_id, file_path, format) SELECT $1, id, $2, 'MKV' FROM m",
    )
    .bind(Uuid::now_v7())
    .bind(root.path("played.mkv").to_string_lossy().into_owned())
    .execute(&root.server.pool)
    .await
    .unwrap();
    let free = root.file("free.mkv").await;

    let moved = root
        .post(
            "bulk-move",
            json!({"file_ids": [added, played, free], "directory": "x"}),
        )
        .await;
    assert_eq!(moved["moved"], 1);
    assert_eq!(failed_ids(&moved), [added, played]);
    let deleted = root
        .post("bulk-delete", json!({"file_ids": [added, played, free]}))
        .await;
    assert_eq!(deleted["deleted"], 1, "one refusal does not stop the rest");
    assert_eq!(failed_ids(&deleted), [added, played]);
    assert!(root.path("added.mkv").exists());
    assert!(root.path("played.mkv").exists());
}

#[tokio::test]
async fn nothing_leaves_the_media_root() {
    let root = Root::new().await;
    let outside = TempDir::new().unwrap();
    let secret = outside.path().join("secret.mkv");
    std::fs::write(&secret, "secret").unwrap();
    std::os::unix::fs::symlink(outside.path(), root.path("escape")).unwrap();
    let file = root.file("a.mkv").await;
    let admin = root.server.admin_client();

    for directory in ["..", "../x", "a/../../x", "/tmp", "./x", "x/..", "a\0b"] {
        admin
            .post_json(
                &format!("{FILES}/bulk-move"),
                &json!({"file_ids": [file], "directory": directory}),
            )
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
    for directory in ["escape", "escape/deeper"] {
        let body = root
            .post(
                "bulk-move",
                json!({"file_ids": [file], "directory": directory}),
            )
            .await;
        assert_eq!(failed_ids(&body), [file], "{directory}");
    }
    assert!(root.path("a.mkv").exists());
    assert!(!outside.path().join("deeper").exists());
    assert!(!outside.path().join("a.mkv").exists());

    let rows = [
        root.row(&root.path("escape/secret.mkv")).await,
        root.row(&secret).await,
        root.row(
            &root
                .path("..")
                .join(outside.path().file_name().unwrap())
                .join("secret.mkv"),
        )
        .await,
    ];
    let deleted = root.post("bulk-delete", json!({"file_ids": rows})).await;
    assert_eq!(failed_ids(&deleted), rows);
    let moved = root
        .post("bulk-move", json!({"file_ids": rows, "directory": "in"}))
        .await;
    assert_eq!(failed_ids(&moved), rows);
    assert_eq!(std::fs::read_to_string(&secret).unwrap(), "secret");
}

#[tokio::test]
async fn only_an_admin_changes_the_disk() {
    let root = Root::new().await;
    let file = root.file("a.mkv").await;
    let body = json!({"file_ids": [file], "directory": "x"});
    for role in ["viewer", "contributor"] {
        let client = create_user_client(&root.server, &format!("{role}@disk.test"), role).await;
        for action in ["bulk-delete", "bulk-move"] {
            client
                .post_json(&format!("{FILES}/{action}"), &body)
                .await
                .assert_status(StatusCode::FORBIDDEN);
        }
    }
    assert!(root.path("a.mkv").exists());
}

// =============================================================================
// Probe, frame, clip
// =============================================================================

fn make_video(path: &Path) {
    let status = std::process::Command::new("ffmpeg")
        .args(
            "-v error -y -f lavfi -i testsrc=s=640x360:r=10 -f lavfi -i sine=r=48000 -t 3"
                .split(' '),
        )
        .args("-c:v mpeg4 -c:a ac3 -metadata:s:a:0 language=eng".split(' '))
        .arg(path)
        .status()
        .unwrap();
    assert!(status.success());
}

#[tokio::test]
async fn a_waiting_video_can_be_looked_into() {
    let root = Root::new().await;
    let path = root.path("odd 'name' [x].mkv");
    make_video(&path);
    let id = root.row(&path).await;
    let client = create_user_client(&root.server, "contributor@disk.test", "contributor").await;

    let probe: Value = client.get(&format!("{FILES}/{id}/probe")).await.json();
    assert_eq!(probe["width"], 640, "{probe}");
    assert_eq!(probe["height"], 360);
    assert_eq!(probe["video_codec"], "mpeg4");
    assert_eq!(probe["audio_codecs"], json!(["ac3"]));
    assert_eq!(probe["audio_languages"], json!(["eng"]));
    assert_eq!(probe["subtitle_languages"], json!([]));
    assert!((2.5..3.5).contains(&probe["duration_seconds"].as_f64().unwrap()));
    assert!(probe["file_size"].as_u64().unwrap() > 0);
    assert!(probe["modified_at"].is_string());

    for at in ["0", "0.5", "1", "7"] {
        let frame = client
            .get(&format!("{FILES}/{id}/frame?at={at}&w=320"))
            .await;
        frame.assert_ok();
        assert_eq!(frame.headers["content-type"], "image/jpeg");
        assert_eq!(frame.headers["cache-control"], "private, max-age=3600");
        let picture = image::load_from_memory(frame.bytes()).unwrap();
        assert_eq!(picture.width(), 320, "at {at}");
    }

    let clip = client.get(&format!("{FILES}/{id}/clip.mp4?at=0.3")).await;
    clip.assert_ok();
    assert_eq!(clip.headers["content-type"], "video/mp4");
    let saved = root.path("clip.mp4");
    std::fs::write(&saved, clip.bytes()).unwrap();
    let made = kobbler_media::ffmpeg::probe::probe(&saved).await.unwrap();
    assert_eq!(made.video_streams[0].codec, "h264");
    assert_eq!(made.audio_streams[0].codec, "aac");
}

#[tokio::test]
async fn a_file_that_is_no_video_says_so() {
    let root = Root::new().await;
    let id = root.file("broken.mkv").await;
    let client = root.server.admin_client();

    let probe = client.get(&format!("{FILES}/{id}/probe")).await;
    probe.assert_ok();
    let probe: Value = probe.json();
    assert_eq!(probe["file_size"], "broken.mkv".len());
    for field in ["duration_seconds", "width", "video_codec", "audio_codecs"] {
        assert!(probe[field].is_null(), "{field}");
    }
    for look in ["frame", "clip.mp4"] {
        client
            .get(&format!("{FILES}/{id}/{look}"))
            .await
            .assert_status(StatusCode::UNPROCESSABLE_ENTITY);
        client
            .get(&format!("{FILES}/{}/{look}", Uuid::now_v7()))
            .await
            .assert_status(StatusCode::NOT_FOUND);
    }
    create_user_client(&root.server, "viewer@disk.test", "viewer")
        .await
        .get(&format!("{FILES}/{id}/probe"))
        .await
        .assert_status(StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn folders_and_files_carry_size_and_date() {
    let root = Root::new().await;
    let file = root.file("dump_1/a.mkv").await;
    root.file("dump_1/deep/b.mkv").await;
    root.file("dumpX1/c.mkv").await;
    let written = time::macros::datetime!(2020-01-02 03:04:05 UTC);
    sqlx::query("UPDATE media_root_files SET file_mtime = $2 WHERE id = $1")
        .bind(file)
        .bind(written)
        .execute(&root.server.pool)
        .await
        .unwrap();
    let client = root.server.admin_client();
    let base = format!("/api/v1/admin/media-roots/{}", root.id);

    let folders: Value = client.get(&format!("{base}/directories")).await.json();
    assert_eq!(folders[0]["path"], "dump_1", "{folders}");
    assert_eq!(folders[0]["file_count"], 2);
    assert_eq!(folders[0]["total_size"], 6);
    let inner: Value = client
        .get(&format!("{base}/directories?parent=dump_1"))
        .await
        .json();
    assert_eq!(inner.as_array().unwrap().len(), 1, "{inner}");

    let dated = "2020-01-02T03:04:05Z";
    let inbox: Value = client.get(&format!("{base}/inbox")).await.json();
    let item = &inbox["items"][0];
    assert_eq!(item["modified_at"], dated, "{inbox}");
    assert!(item["created_at"].is_string());
    for query in ["directory=dump_1", "directory=dump_1&lite=true"] {
        let files: Value = client.get(&format!("{base}/files?{query}")).await.json();
        assert_eq!(files["items"][0]["modified_at"], dated, "{query}");
    }
}

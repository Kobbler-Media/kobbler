//! "Identify as" on a book already in the library: its file goes to the book picked, and leaves
//! the one it was on.

use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::audiobook_files::{self, AudiobookFileInput};
use kobbler_db::repositories::book_files::{self, BookFileInput};
use kobbler_db::repositories::media_root_files::{self, MediaRootFileInput};
use kobbler_jobs::handlers::media_root_bulk_resolve::MediaRootBulkResolveHandler;
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

const FILES: &str = "/api/v1/admin/media-roots/files";

struct Rig {
    server: TestServer,
    root: Uuid,
    audio: bool,
    right: Uuid,
    wrong: Uuid,
    _dir: TempDir,
}

impl Rig {
    async fn new(audio: bool) -> Self {
        let server = TestServer::start_api_only().await;
        let dir = TempDir::new().unwrap();
        let resp = server
            .admin_client()
            .post_json(
                "/api/v1/admin/media-roots",
                &json!({
                    "path": dir.path().to_string_lossy(),
                    "name": "Books",
                    "media_type": if audio { "audiobook" } else { "book" },
                }),
            )
            .await;
        let root = resp.json::<Value>()["id"]
            .as_str()
            .unwrap()
            .parse()
            .unwrap();
        let right = create_book(&server, "The Right Book").await;
        let wrong = create_book(&server, "The Wrong Book").await;
        Self {
            server,
            root,
            audio,
            right,
            wrong,
            _dir: dir,
        }
    }

    fn path(&self, name: &str) -> String {
        format!("/media/{name}.{}", if self.audio { "m4b" } else { "epub" })
    }

    async fn on_wrong_book(&self, name: &str) -> Uuid {
        let (file, _) = media_root_files::upsert_by_path(
            &self.server.pool,
            MediaRootFileInput {
                media_root_id: self.root,
                file_path: self.path(name),
                file_name: name.to_string(),
                file_size: Some(1000),
                file_mtime: None,
                file_fingerprint: None,
            },
        )
        .await
        .unwrap();
        self.link(file, self.wrong).await;
        assert_eq!(self.owners(name).await, [self.wrong]);
        media_root_files::set_review(&self.server.pool, file, &json!([candidate()]))
            .await
            .unwrap();
        file
    }

    async fn post(&self, path: &str, body: Value) {
        let resp = self.server.admin_client().post_json(path, &body).await;
        assert!(resp.status.is_success(), "{path}: {}", resp.text());
    }

    async fn link(&self, file: Uuid, book: Uuid) {
        let body = json!({"entity_type": "book", "entity_id": book});
        self.post(&format!("{FILES}/{file}/link"), body).await;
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

    async fn rows(&self, name: &str) -> Vec<(Uuid, Uuid)> {
        let sql = if self.audio {
            "SELECT id, book_id FROM audiobook_files WHERE file_path = $1"
        } else {
            "SELECT id, book_id FROM book_files WHERE file_path = $1"
        };
        sqlx::query_as(sql)
            .bind(self.path(name))
            .fetch_all(&self.server.pool)
            .await
            .unwrap()
    }

    async fn owners(&self, name: &str) -> Vec<Uuid> {
        self.rows(name).await.into_iter().map(|r| r.1).collect()
    }
}

fn candidate() -> Value {
    json!({
        "provider": "hardcover",
        "provider_id": "77",
        "title": "The Right Book",
        "authors": ["Test Author"],
        "confidence": 0.97,
    })
}

async fn every_way_of_identifying_moves_the_file(audio: bool) {
    let t = Rig::new(audio).await;
    // Linking comes first: only a book with a file is found by its title.
    for way in ["link", "bulk-link", "add", "group", "manual"] {
        let file = t.on_wrong_book(way).await;
        let before = t.rows(way).await[0].0;
        sqlx::query("DELETE FROM job_status WHERE job_type = 'search_index'")
            .execute(&t.server.pool)
            .await
            .unwrap();
        match way {
            "link" => t.link(file, t.right).await,
            "bulk-link" => {
                let body = json!({"file_ids": [file], "entity_type": "book", "entity_id": t.right});
                t.post(&format!("{FILES}/bulk-link"), body).await;
            }
            "add" => t.post(&format!("{FILES}/{file}/add"), json!({})).await,
            "group" => t.bulk_resolve(json!({"file_ids": [file]})).await,
            _ => {
                t.bulk_resolve(json!({"file_ids": [file], "candidate": candidate()}))
                    .await;
            }
        }
        assert_eq!(t.owners(way).await, [t.right], "{way}");
        if way == "link" {
            assert_eq!(t.rows(way).await[0].0, before, "the same file row moves");
        }
        let reindexed: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM job_status
             WHERE job_type = 'search_index' AND payload->>'entity_id' = $1)",
        )
        .bind(t.wrong.to_string())
        .fetch_one(&t.server.pool)
        .await
        .unwrap();
        assert!(
            reindexed,
            "{way}: search still has the file on the old book"
        );
    }
}

#[tokio::test]
async fn an_ebook_moves() {
    every_way_of_identifying_moves_the_file(false).await;
}

#[tokio::test]
async fn an_audiobook_moves() {
    every_way_of_identifying_moves_the_file(true).await;
}

#[tokio::test]
async fn a_file_already_on_both_books_stays_only_on_the_one_picked() {
    for audio in [false, true] {
        let t = Rig::new(audio).await;
        let file = t.on_wrong_book("both").await;
        let file_path = t.path("both");
        if audio {
            let input = AudiobookFileInput {
                book_id: t.right,
                format: "M4B".into(),
                file_path,
                source_type: Some("media_root".into()),
                ..Default::default()
            };
            audiobook_files::create(&t.server.pool, input)
                .await
                .unwrap();
        } else {
            let input = BookFileInput {
                book_id: t.right,
                format: "EPUB".into(),
                file_path,
                source_type: Some("media_root".into()),
                ..Default::default()
            };
            book_files::upsert(&t.server.pool, input).await.unwrap();
        }
        t.link(file, t.right).await;
        assert_eq!(t.owners("both").await, [t.right], "audio: {audio}");
    }
}

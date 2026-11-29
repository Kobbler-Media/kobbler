use super::*;
use serde_json::{Value, json};
use std::path::PathBuf;
use time::OffsetDateTime;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LibraryKind {
    Movie,
    Show,
    League,
    Book,
}

pub const LIBRARY_KINDS: [LibraryKind; 4] = [
    LibraryKind::Movie,
    LibraryKind::Show,
    LibraryKind::League,
    LibraryKind::Book,
];

impl LibraryKind {
    pub fn path(self) -> &'static str {
        match self {
            Self::Movie => "/api/v1/admin/movies",
            Self::Show => "/api/v1/admin/tv/shows",
            Self::League => "/api/v1/admin/sports/leagues",
            Self::Book => "/api/v1/library/books",
        }
    }

    /// The `kind` the bulk-delete endpoint knows it by.
    pub fn wire(self) -> &'static str {
        match self {
            Self::Movie => "movie",
            Self::Show | Self::League => "show",
            Self::Book => "book",
        }
    }

    pub async fn create(self, server: &TestServer, title: &str) -> Uuid {
        if self == Self::Book {
            return create_book(server, title).await;
        }
        let resp = server
            .admin_client()
            .post_json(self.path(), &json!({ "title": title, "year": 2024 }))
            .await;
        resp.assert_success();
        let body: Value = resp.json();
        body["id"].as_str().unwrap().parse().unwrap()
    }

    pub async fn exists(self, server: &TestServer, id: Uuid) -> bool {
        let table = match self {
            Self::Movie => "movies",
            Self::Show | Self::League => "tv_shows",
            Self::Book => "books",
        };
        let sql = format!("SELECT EXISTS (SELECT 1 FROM {table} WHERE id = $1)");
        sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
            .bind(id)
            .fetch_one(&server.pool)
            .await
            .unwrap()
    }

    /// Give the title one file: on disk, and scanned. As in a scanned library, the size and
    /// the date of a video are known only to `media_root_files`.
    pub async fn add_file(
        self,
        server: &TestServer,
        id: Uuid,
        name: &str,
        size: i64,
        mtime: OffsetDateTime,
    ) -> PathBuf {
        let path = media_dir(server).join(name);
        std::fs::write(&path, name).unwrap();
        let path_str = path.to_string_lossy().to_string();
        scan_row(server, &path_str, size, mtime).await;
        match self {
            Self::Movie => {
                sqlx::query(
                    "INSERT INTO movie_files (id, movie_id, file_path, format) VALUES ($1, $2, $3, 'mkv')",
                )
                .bind(Uuid::now_v7())
                .bind(id)
                .bind(&path_str)
                .execute(&server.pool)
                .await
                .unwrap();
            }
            Self::Show | Self::League => {
                let episode = add_episode(server, id).await;
                link_episode_file(server, &[episode], &path_str).await;
            }
            Self::Book => {
                sqlx::query(
                    "INSERT INTO book_files (id, book_id, format, size_bytes, file_path, added_at)
                     VALUES ($1, $2, $3, $4, $5, NOW())",
                )
                .bind(Uuid::now_v7())
                .bind(id)
                .bind(name)
                .bind(size)
                .bind(&path_str)
                .execute(&server.pool)
                .await
                .unwrap();
            }
        }
        path
    }
}

pub fn media_dir(server: &TestServer) -> PathBuf {
    let dir = PathBuf::from(server.storage_root()).join("media");
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

async fn scan_row(server: &TestServer, path: &str, size: i64, mtime: OffsetDateTime) {
    let root = media_dir(server).to_string_lossy().to_string();
    let root_id: Uuid = sqlx::query_scalar(
        "INSERT INTO media_roots (id, path, media_type) VALUES ($1, $2, 'movie')
         ON CONFLICT (path) DO UPDATE SET id = media_roots.id RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(root)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO media_root_files
             (id, media_root_id, file_path, file_name, file_size, file_mtime, match_status)
         VALUES ($1, $2, $3, 'f', $4, $5, 'added')",
    )
    .bind(Uuid::now_v7())
    .bind(root_id)
    .bind(path)
    .bind(size)
    .bind(mtime)
    .execute(&server.pool)
    .await
    .unwrap();
}

pub async fn add_episode(server: &TestServer, show_id: Uuid) -> Uuid {
    let season: Uuid = sqlx::query_scalar(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order)
         VALUES ($1, $2, '1', 1)
         ON CONFLICT (show_id, season_identifier) DO UPDATE SET season_sort_order = 1
         RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(show_id)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    let episode = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order)
         VALUES ($1, $2, $1::text, 1)",
    )
    .bind(episode)
    .bind(season)
    .execute(&server.pool)
    .await
    .unwrap();
    episode
}

pub async fn link_episode_file(server: &TestServer, episodes: &[Uuid], path: &str) {
    let file = Uuid::now_v7();
    sqlx::query("INSERT INTO tv_episode_files (id, file_path, format) VALUES ($1, $2, 'mkv')")
        .bind(file)
        .bind(path)
        .execute(&server.pool)
        .await
        .unwrap();
    for episode in episodes {
        sqlx::query(
            "INSERT INTO tv_episode_file_episodes (episode_file_id, episode_id) VALUES ($1, $2)",
        )
        .bind(file)
        .bind(episode)
        .execute(&server.pool)
        .await
        .unwrap();
    }
}

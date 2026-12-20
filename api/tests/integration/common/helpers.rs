//! Test helper functions for creating file records.
//!
//! Since `is_in_library` is now derived from file existence, tests that need
//! a book/movie/episode to appear "in library" must create actual file records.

use kobbler_db::repositories::{book_files, movie_files, tv_episode_files};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use super::TestServer;

/// Create a minimal book file record so the book appears in-library.
pub async fn create_stub_book_file(pool: &PgPool, book_id: Uuid) -> Uuid {
    book_files::create(
        pool,
        book_files::BookFileInput {
            book_id,
            format: "EPUB".to_string(),
            size_bytes: 1024,
            file_path: format!("/test/books/{book_id}.epub"),
            source_type: Some("test".to_string()),
            source_metadata: Some(json!({})),
            ..Default::default()
        },
    )
    .await
    .expect("create_stub_book_file failed")
}

/// Create a minimal movie file record so the movie appears in-library.
pub async fn create_stub_movie_file(pool: &PgPool, movie_id: Uuid) -> Uuid {
    movie_files::create(
        pool,
        movie_files::MovieFileInput {
            movie_id,
            file_path: format!("/test/movies/{movie_id}.mkv"),
            file_size: Some(1024),
            format: "mkv".to_string(),
            ..Default::default()
        },
    )
    .await
    .expect("create_stub_movie_file failed")
}

/// Create a minimal episode file and link it so the episode appears in-library.
pub async fn create_stub_episode_file(pool: &PgPool, episode_id: Uuid) -> Uuid {
    let file_id = tv_episode_files::create(
        pool,
        tv_episode_files::EpisodeFileInput {
            file_path: format!("/test/episodes/{episode_id}.mkv"),
            file_size: Some(1024),
            file_fingerprint: None,
            format: "mkv".to_string(),
            quality: None,
            languages: None,
            subtitles: None,
            source_type: Some("test".to_string()),
            source_metadata: Some(json!({})),
            video_codec: None,
            video_width: None,
            video_height: None,
            video_bitrate_kbps: None,
            framerate: None,
            bit_depth: None,
            is_hdr: false,
            is_interlaced: false,
            hdr_format: None,
            duration_seconds: None,
            container: None,
            overall_bitrate_kbps: None,
        },
    )
    .await
    .expect("create_stub_episode_file failed");
    tv_episode_files::link_episodes(pool, file_id, &[episode_id])
        .await
        .expect("link_episodes failed");
    file_id
}

/// A show with one season and one episode, as (show, season, episode).
pub async fn create_show_season_episode(server: &TestServer, title: &str) -> (Uuid, Uuid, Uuid) {
    let show: Value = server
        .admin_client()
        .post_json("/api/v1/admin/tv/shows", &json!({ "title": title }))
        .await
        .json();
    let show_id: Uuid = show["id"].as_str().unwrap().parse().unwrap();

    let season: Value = server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/tv/shows/{show_id}/seasons"),
            &json!({ "season_identifier": "1", "season_sort_order": 1 }),
        )
        .await
        .json();
    let season_id: Uuid = season["id"].as_str().unwrap().parse().unwrap();

    let ep: Value = server
        .admin_client()
        .post_json(
            &format!("/api/v1/admin/tv/seasons/{season_id}/episodes"),
            &json!({ "episode_identifier": "1", "episode_sort_order": 1, "title": "Ep 1" }),
        )
        .await
        .json();
    let episode_id: Uuid = ep["id"].as_str().unwrap().parse().unwrap();

    (show_id, season_id, episode_id)
}

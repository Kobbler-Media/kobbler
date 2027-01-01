//! Tests for database cleanup orphan deletion queries.

use crate::common::*;
use kobbler_db::repositories::{books, movies, tv_shows};
use serde_json::{Value, json};
use uuid::Uuid;

// =============================================================================
// Test Helpers
// =============================================================================

/// Create a movie via the API, set want_status='none', backdate updated_at.
/// Returns the movie UUID.
async fn create_unwanted_movie(server: &TestServer, title: &str) -> Uuid {
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/movies",
            &json!({
                "title": title,
                "year": 2024,
                "identifiers": { "tmdb_id": Uuid::now_v7().to_string() }
            }),
        )
        .await;
    resp.assert_status(reqwest::StatusCode::CREATED);
    let id: Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();

    // Set want_status='none' and backdate past 30-minute grace period
    sqlx::query(
        "UPDATE movies SET want_status = 'none', updated_at = NOW() - INTERVAL '1 hour' WHERE id = $1",
    )
    .bind(id)
    .execute(&server.pool)
    .await
    .unwrap();

    id
}

/// Create a TV show/season/episode chain that wants nothing at any level, with
/// the show and episode backdated past the cleanup's grace period.
/// Returns (show_id, season_id, episode_id).
async fn create_unwanted_tv_chain(server: &TestServer, title: &str) -> (Uuid, Uuid, Uuid) {
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/tv/shows",
            &json!({
                "title": title,
                "year": 2024,
                "identifiers": { "tmdb_id": Uuid::now_v7().to_string() }
            }),
        )
        .await;
    resp.assert_status(reqwest::StatusCode::CREATED);
    let show_id: Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();

    let season_id = Uuid::now_v7();
    sqlx::query(
        r#"
        INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special, auto_want_mode)
        VALUES ($1, $2, '1', 1, false, 'none')
        "#,
    )
    .bind(season_id)
    .bind(show_id)
    .execute(&server.pool)
    .await
    .unwrap();

    let episode_id = Uuid::now_v7();
    sqlx::query(
        r#"
        INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title, want_status, updated_at)
        VALUES ($1, $2, '1', 1, 'Episode 1', 'none', NOW() - INTERVAL '1 hour')
        "#,
    )
    .bind(episode_id)
    .bind(season_id)
    .execute(&server.pool)
    .await
    .unwrap();

    sqlx::query(
        "UPDATE tv_shows SET auto_want_mode = 'none', created_at = NOW() - INTERVAL '1 hour' WHERE id = $1",
    )
        .bind(show_id)
        .execute(&server.pool)
        .await
        .unwrap();

    (show_id, season_id, episode_id)
}

/// Assert a movie exists in the database.
async fn movie_exists(pool: &sqlx::PgPool, id: Uuid) -> bool {
    sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM movies WHERE id = $1)")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

/// Assert a TV show exists in the database.
async fn show_exists(pool: &sqlx::PgPool, id: Uuid) -> bool {
    sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM tv_shows WHERE id = $1)")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

/// Assert a TV season exists in the database.
async fn season_exists(pool: &sqlx::PgPool, id: Uuid) -> bool {
    sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM tv_seasons WHERE id = $1)")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

/// Assert a TV episode exists in the database.
async fn episode_exists(pool: &sqlx::PgPool, id: Uuid) -> bool {
    sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM tv_episodes WHERE id = $1)")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

// =============================================================================
// Tests
// =============================================================================

/// Movie with all files unavailable and want_status='none' should be deleted.
#[tokio::test]
async fn test_movie_unavailable_files_deleted() {
    let server = TestServer::start_api_only().await;
    let movie_id = create_unwanted_movie(&server, "Unavailable Movie").await;

    // Create a movie file and mark it unavailable
    let file_id = create_stub_movie_file(&server.pool, movie_id).await;
    sqlx::query("UPDATE movie_files SET available = false WHERE id = $1")
        .bind(file_id)
        .execute(&server.pool)
        .await
        .unwrap();

    let deleted = movies::delete_orphaned_movies(&server.pool).await.unwrap();
    assert!(
        deleted.contains(&movie_id),
        "Movie with only unavailable files should be deleted"
    );
    assert!(!movie_exists(&server.pool, movie_id).await);
}

/// Movie with at least one available file should NOT be deleted.
#[tokio::test]
async fn test_movie_available_files_kept() {
    let server = TestServer::start_api_only().await;
    let movie_id = create_unwanted_movie(&server, "Available Movie").await;

    // Create a movie file that is available (default)
    create_stub_movie_file(&server.pool, movie_id).await;

    let deleted = movies::delete_orphaned_movies(&server.pool).await.unwrap();
    assert!(
        !deleted.contains(&movie_id),
        "Movie with available files should NOT be deleted"
    );
    assert!(movie_exists(&server.pool, movie_id).await);
}

/// A show with only unavailable files, no want and no watchlist entry is deleted
/// whole: its seasons and episodes go with it.
#[tokio::test]
async fn test_tv_cascade_cleanup_unavailable_files() {
    let server = TestServer::start_api_only().await;
    let (show_id, season_id, episode_id) =
        create_unwanted_tv_chain(&server, "Unavailable Show").await;

    let file_id = create_stub_episode_file(&server.pool, episode_id).await;
    sqlx::query("UPDATE tv_episode_files SET available = false WHERE id = $1")
        .bind(file_id)
        .execute(&server.pool)
        .await
        .unwrap();

    let deleted_shows = tv_shows::delete_orphaned(&server.pool).await.unwrap();
    assert!(deleted_shows.contains(&show_id));
    assert!(!show_exists(&server.pool, show_id).await);
    assert!(!season_exists(&server.pool, season_id).await);
    assert!(!episode_exists(&server.pool, episode_id).await);
}

/// What keeps a show that otherwise has no use. Its file-less episodes stay with
/// it: they are the listing the refresh keeps current.
#[tokio::test]
async fn test_tv_show_kept_while_anything_holds_it() {
    let server = TestServer::start_api_only().await;
    let user_id = create_user(&server, "watchlist@test.com").await;

    let cases: [(&str, &str); 5] = [
        ("an available file", "file"),
        (
            "a want on the show",
            "UPDATE tv_shows SET auto_want_mode = 'new_only' WHERE id = $1",
        ),
        (
            "a want on a season",
            "UPDATE tv_seasons SET auto_want_mode = 'all' WHERE show_id = $1",
        ),
        (
            "a wanted episode",
            "UPDATE tv_episodes SET want_status = 'wanted' WHERE season_id IN (SELECT id FROM tv_seasons WHERE show_id = $1)",
        ),
        ("a watchlist entry", "watchlist"),
    ];

    for (why, hold) in cases {
        let (show_id, season_id, episode_id) = create_unwanted_tv_chain(&server, why).await;
        let bare_episode = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title, want_status, updated_at)
             VALUES ($1, $2, '2', 2, 'Episode 2', 'none', NOW() - INTERVAL '1 hour')",
        )
        .bind(bare_episode)
        .bind(season_id)
        .execute(&server.pool)
        .await
        .unwrap();

        match hold {
            "file" => {
                create_stub_episode_file(&server.pool, episode_id).await;
            }
            "watchlist" => {
                sqlx::query(
                    "INSERT INTO watchlist_items (user_id, media_type, media_id) VALUES ($1, 'show', $2)",
                )
                .bind(user_id)
                .bind(show_id)
                .execute(&server.pool)
                .await
                .unwrap();
            }
            sql => {
                sqlx::query(sqlx::AssertSqlSafe(sql))
                    .bind(show_id)
                    .execute(&server.pool)
                    .await
                    .unwrap();
            }
        }

        let deleted = tv_shows::delete_orphaned(&server.pool).await.unwrap();
        assert!(!deleted.contains(&show_id), "{why}");
        assert!(season_exists(&server.pool, season_id).await, "{why}");
        assert!(episode_exists(&server.pool, bare_episode).await, "{why}");
    }
}

#[tokio::test]
async fn a_movie_without_a_file_is_kept_while_somebody_has_done_something_with_it() {
    let server = TestServer::start_api_only().await;
    let user_id = create_user(&server, "viewer@test.com").await;

    for (why, hold, kept) in [
        (
            "opened and left alone",
            "INSERT INTO movie_watch_states (movie_id, user_id) VALUES ($1, $2)",
            false,
        ),
        (
            "watched",
            "INSERT INTO movie_watch_states (movie_id, user_id, watched) VALUES ($1, $2, true)",
            true,
        ),
        (
            "rated",
            "INSERT INTO movie_watch_states (movie_id, user_id, rating) VALUES ($1, $2, 4)",
            true,
        ),
        (
            "on a watchlist",
            "INSERT INTO watchlist_items (media_id, user_id, media_type) VALUES ($1, $2, 'movie')",
            true,
        ),
        (
            "edited",
            "UPDATE movies SET user_edited_at = NOW() WHERE id = $1 AND $2::uuid IS NOT NULL",
            true,
        ),
    ] {
        let id = create_unwanted_movie(&server, why).await;
        sqlx::query(sqlx::AssertSqlSafe(hold))
            .bind(id)
            .bind(user_id)
            .execute(&server.pool)
            .await
            .unwrap();

        let deleted = movies::delete_orphaned_movies(&server.pool).await.unwrap();
        assert_eq!(!deleted.contains(&id), kept, "{why}");
    }
}

#[tokio::test]
async fn a_show_without_a_file_is_kept_while_somebody_has_done_something_with_it() {
    let server = TestServer::start_api_only().await;
    let user_id = create_user(&server, "viewer@test.com").await;

    for (why, hold, kept) in [
        (
            "an episode opened and left alone",
            "INSERT INTO tv_watch_states (episode_id, user_id) SELECT e.id, $2 FROM tv_episodes e JOIN tv_seasons s ON s.id = e.season_id WHERE s.show_id = $1",
            false,
        ),
        (
            "a watched episode",
            "INSERT INTO tv_watch_states (episode_id, user_id, watched) SELECT e.id, $2, true FROM tv_episodes e JOIN tv_seasons s ON s.id = e.season_id WHERE s.show_id = $1",
            true,
        ),
        (
            "a rated episode",
            "INSERT INTO tv_watch_states (episode_id, user_id, rating) SELECT e.id, $2, 4 FROM tv_episodes e JOIN tv_seasons s ON s.id = e.season_id WHERE s.show_id = $1",
            true,
        ),
        (
            "a rated show",
            "INSERT INTO tv_show_ratings (show_id, user_id, rating) VALUES ($1, $2, 4)",
            true,
        ),
    ] {
        let (show_id, _, _) = create_unwanted_tv_chain(&server, why).await;
        sqlx::query(sqlx::AssertSqlSafe(hold))
            .bind(show_id)
            .bind(user_id)
            .execute(&server.pool)
            .await
            .unwrap();

        let deleted = tv_shows::delete_orphaned(&server.pool).await.unwrap();
        assert_eq!(!deleted.contains(&show_id), kept, "{why}");
    }
}

#[tokio::test]
async fn a_book_without_a_file_is_kept_while_somebody_has_done_something_with_it() {
    let server = TestServer::start_api_only().await;
    let user_id = create_user(&server, "reader@test.com").await;
    sqlx::query("INSERT INTO shelves (id, user_id, name) VALUES ($1, $2, 'Holiday')")
        .bind(Uuid::now_v7())
        .bind(user_id)
        .execute(&server.pool)
        .await
        .unwrap();

    for (why, hold, kept) in [
        ("nothing", None, false),
        (
            "opened and left alone",
            Some("INSERT INTO user_book_data (book_id, user_id) VALUES ($1, $2)"),
            false,
        ),
        (
            "finished",
            Some(
                "INSERT INTO user_book_data (book_id, user_id, reading_status) VALUES ($1, $2, 'finished')",
            ),
            true,
        ),
        (
            "rated",
            Some("INSERT INTO user_book_data (book_id, user_id, rating) VALUES ($1, $2, 4)"),
            true,
        ),
        (
            "on a shelf",
            Some(
                "INSERT INTO shelf_items (book_id, shelf_id) SELECT $1, id FROM shelves WHERE user_id = $2",
            ),
            true,
        ),
        (
            "edited",
            Some("UPDATE books SET user_edited_at = NOW() WHERE id = $1 AND $2::uuid IS NOT NULL"),
            true,
        ),
    ] {
        let id = create_book(&server, why).await;
        if let Some(sql) = hold {
            sqlx::query(sqlx::AssertSqlSafe(sql))
                .bind(id)
                .bind(user_id)
                .execute(&server.pool)
                .await
                .unwrap();
        }
        sqlx::query(
            "UPDATE books SET want_status = 'none', updated_at = NOW() - INTERVAL '1 hour' WHERE id = $1",
        )
        .bind(id)
        .execute(&server.pool)
        .await
        .unwrap();

        let deleted = books::delete_orphaned_books(&server.pool).await.unwrap();
        assert_eq!(!deleted.contains(&id), kept, "{why}");
    }
}

/// Movie with streamed_at set should NOT be deleted even with no files.
#[tokio::test]
async fn test_debrid_movie_streamed_at_protected() {
    let server = TestServer::start_api_only().await;
    let movie_id = create_unwanted_movie(&server, "Streamed Movie").await;

    // Set streamed_at (debrid streaming happened)
    sqlx::query("UPDATE movies SET streamed_at = NOW() WHERE id = $1")
        .bind(movie_id)
        .execute(&server.pool)
        .await
        .unwrap();

    let deleted = movies::delete_orphaned_movies(&server.pool).await.unwrap();
    assert!(
        !deleted.contains(&movie_id),
        "Movie with streamed_at set should NOT be deleted"
    );
    assert!(movie_exists(&server.pool, movie_id).await);
}

/// Episode with a debrid_stream_sessions row should NOT be deleted even with no files.
#[tokio::test]
async fn test_debrid_episode_stream_session_protected() {
    let server = TestServer::start_api_only().await;
    let (_, _, episode_id) = create_unwanted_tv_chain(&server, "Debrid Episode Show").await;

    // Create a user for the debrid session FK
    let user_id = create_user(&server, "debrid@test.com").await;

    // Insert a debrid stream session for this episode
    sqlx::query(
        r#"
        INSERT INTO debrid_stream_sessions (id, user_id, media_type, media_id, release_title, debrid_provider, filename, filesize)
        VALUES ($1, $2, 'episode', $3, 'Test.S01E01.720p', 'realdebrid', 'test.mkv', 1024)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(user_id)
    .bind(episode_id)
    .execute(&server.pool)
    .await
    .unwrap();

    tv_shows::delete_orphaned(&server.pool).await.unwrap();
    assert!(
        episode_exists(&server.pool, episode_id).await,
        "Episode with debrid stream session should NOT be deleted"
    );
}

/// Show with streamed_at set should NOT be deleted even with no seasons.
#[tokio::test]
async fn test_debrid_show_streamed_at_protected() {
    let server = TestServer::start_api_only().await;
    let resp = server
        .admin_client()
        .post_json(
            "/api/v1/admin/tv/shows",
            &json!({
                "title": "Streamed Show",
                "year": 2024,
                "identifiers": { "tmdb_id": Uuid::now_v7().to_string() }
            }),
        )
        .await;
    resp.assert_status(reqwest::StatusCode::CREATED);
    let show_id: Uuid = resp.json::<Value>()["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();

    sqlx::query(
        "UPDATE tv_shows SET auto_want_mode = 'none', streamed_at = NOW(),
                             created_at = NOW() - INTERVAL '1 hour' WHERE id = $1",
    )
    .bind(show_id)
    .execute(&server.pool)
    .await
    .unwrap();

    // Delete any auto-created seasons so the show would otherwise be orphaned
    sqlx::query("DELETE FROM tv_seasons WHERE show_id = $1")
        .bind(show_id)
        .execute(&server.pool)
        .await
        .unwrap();

    let deleted = tv_shows::delete_orphaned(&server.pool).await.unwrap();
    assert!(
        !deleted.contains(&show_id),
        "Show with streamed_at set should NOT be deleted"
    );
    assert!(show_exists(&server.pool, show_id).await);
}

/// A show added by streaming one episode keeps every episode and season of it. The stub
/// show has no files and no want, so without this its unstreamed episodes were swept,
/// their seasons after them, leaving only the one episode that had a stream session.
#[tokio::test]
async fn test_streamed_show_keeps_unstreamed_episodes_and_seasons() {
    let server = TestServer::start_api_only().await;
    let (show_id, season_id, episode_id) =
        create_unwanted_tv_chain(&server, "Streamed Show Siblings").await;

    sqlx::query("UPDATE tv_shows SET streamed_at = NOW() WHERE id = $1")
        .bind(show_id)
        .execute(&server.pool)
        .await
        .unwrap();

    tv_shows::delete_orphaned(&server.pool).await.unwrap();
    assert!(show_exists(&server.pool, show_id).await);
    assert!(season_exists(&server.pool, season_id).await);
    assert!(
        episode_exists(&server.pool, episode_id).await,
        "Episode of a streamed show should NOT be deleted"
    );
}

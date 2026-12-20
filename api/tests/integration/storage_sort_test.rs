use crate::common::*;
use serde_json::Value;
use time::OffsetDateTime;
use time::macros::datetime;
use uuid::Uuid;

const OLD: OffsetDateTime = datetime!(2010-01-01 0:00 UTC);
const MID: OffsetDateTime = datetime!(2015-01-01 0:00 UTC);
const NEW: OffsetDateTime = datetime!(2020-01-01 0:00 UTC);

/// Walks the list two at a time, so every order is also checked across page boundaries.
async fn walk(server: &TestServer, kind: LibraryKind, sort: &str) -> Vec<Value> {
    let mut items = Vec::new();
    let mut cursor: Option<String> = None;
    for _ in 0..10 {
        let mut url = format!("{}?sort={sort}&limit=2", kind.path());
        if let Some(c) = &cursor {
            url.push_str(&format!("&cursor={c}&direction=forward"));
        }
        let resp = server.admin_client().get(&url).await;
        resp.assert_ok();
        let page: Value = resp.json();
        items.extend(page["items"].as_array().unwrap().clone());
        cursor = page["next_cursor"].as_str().map(String::from);
        if cursor.is_none() {
            return items;
        }
    }
    panic!("{kind:?} sort={sort} never ran out of pages");
}

fn titles(items: &[Value]) -> Vec<&str> {
    items.iter().map(|i| i["title"].as_str().unwrap()).collect()
}

#[tokio::test]
async fn every_section_sorts_by_size_and_file_date() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        for (title, file) in [
            ("Alpha", Some((100, NEW))),
            ("Bravo", Some((300, OLD))),
            ("Charlie", Some((200, MID))),
            ("Delta", None),
        ] {
            let id = kind.create(&server, title).await;
            if let Some((size, mtime)) = file {
                kind.add_file(&server, id, title, size, mtime).await;
            }
        }

        // A title with no files goes last whichever way the list runs.
        for (sort, expected) in [
            ("size_desc", ["Bravo", "Charlie", "Alpha", "Delta"]),
            ("size_asc", ["Alpha", "Charlie", "Bravo", "Delta"]),
            ("file_date_asc", ["Bravo", "Charlie", "Alpha", "Delta"]),
            ("file_date_desc", ["Alpha", "Charlie", "Bravo", "Delta"]),
            ("created_at", ["Delta", "Charlie", "Bravo", "Alpha"]),
            ("title", ["Alpha", "Bravo", "Charlie", "Delta"]),
            ("title_desc", ["Delta", "Charlie", "Bravo", "Alpha"]),
            ("created_at,title", ["Alpha", "Bravo", "Charlie", "Delta"]),
            (
                "created_at,title_desc",
                ["Delta", "Charlie", "Bravo", "Alpha"],
            ),
            ("size_desc,title", ["Bravo", "Charlie", "Alpha", "Delta"]),
        ] {
            let items = walk(&server, kind, sort).await;
            assert_eq!(titles(&items), expected, "{kind:?} sort={sort}");
        }

        let items = walk(&server, kind, "size_desc").await;
        assert_eq!(items[0]["size_bytes"], 300, "{kind:?}");
        assert!(
            items[0]["file_date"]
                .as_str()
                .unwrap()
                .starts_with("2010-01-01"),
            "{kind:?}: {}",
            items[0]["file_date"]
        );
        assert!(items[3]["size_bytes"].is_null(), "{kind:?}");
    }
}

#[tokio::test]
async fn next_airing_pages_past_the_first() {
    let server = TestServer::start_api_only().await;
    for title in ["Alpha", "Bravo", "Charlie"] {
        LibraryKind::Show.create(&server, title).await;
    }
    let items = walk(&server, LibraryKind::Show, "next_airing").await;
    assert_eq!(titles(&items), ["Alpha", "Bravo", "Charlie"]);
}

#[tokio::test]
async fn a_show_counts_a_shared_file_once_and_skips_missing_ones() {
    let server = TestServer::start_api_only().await;
    let show = LibraryKind::Show.create(&server, "Double").await;
    let path = LibraryKind::Show
        .add_file(&server, show, "double.mkv", 500, NEW)
        .await;
    let second = add_episode(&server, show).await;
    sqlx::query(
        "INSERT INTO tv_episode_file_episodes (episode_file_id, episode_id)
         SELECT id, $2 FROM tv_episode_files WHERE file_path = $1",
    )
    .bind(path.to_string_lossy().to_string())
    .bind(second)
    .execute(&server.pool)
    .await
    .unwrap();
    LibraryKind::Show
        .add_file(&server, show, "gone.mkv", 9000, NEW)
        .await;
    sqlx::query("UPDATE tv_episode_files SET available = FALSE WHERE file_path LIKE '%gone.mkv'")
        .execute(&server.pool)
        .await
        .unwrap();

    let items = walk(&server, LibraryKind::Show, "size_desc").await;
    assert_eq!(items[0]["size_bytes"], 500);
}

#[tokio::test]
async fn a_book_counts_its_audio_too() {
    let server = TestServer::start_api_only().await;
    let book: Uuid = LibraryKind::Book.create(&server, "Both").await;
    LibraryKind::Book
        .add_file(&server, book, "both.epub", 10, OLD)
        .await;
    sqlx::query(
        "INSERT INTO audiobook_files (id, book_id, format, file_path, file_size)
         VALUES ($1, $2, 'M4B', '/nowhere/both.m4b', 400)",
    )
    .bind(Uuid::now_v7())
    .bind(book)
    .execute(&server.pool)
    .await
    .unwrap();

    let items = walk(&server, LibraryKind::Book, "size_desc").await;
    assert_eq!(items[0]["size_bytes"], 410);
}

async fn watch(server: &TestServer, kind: LibraryKind, id: Uuid, user: Uuid, at: OffsetDateTime) {
    let sql = match kind {
        LibraryKind::Movie => {
            "INSERT INTO movie_watch_states (movie_id, user_id, watched, watched_at)
             VALUES ($1, $2, TRUE, $3)"
        }
        LibraryKind::Show | LibraryKind::League => {
            "INSERT INTO tv_watch_states (episode_id, user_id, watched, watched_at)
             SELECT e.id, $2, TRUE, $3 FROM tv_episodes e
             JOIN tv_seasons s ON s.id = e.season_id WHERE s.show_id = $1"
        }
        LibraryKind::Book => {
            "INSERT INTO user_book_data
                 (book_id, user_id, reading_status, reading_status_updated_at)
             VALUES ($1, $2, 'finished', $3)"
        }
    };
    sqlx::query(sqlx::AssertSqlSafe(sql))
        .bind(id)
        .bind(user)
        .bind(at)
        .execute(&server.pool)
        .await
        .unwrap();
}

async fn user_id(server: &TestServer, email: &str) -> Uuid {
    sqlx::query_scalar("SELECT id FROM users WHERE email = $1")
        .bind(email)
        .fetch_one(&server.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn every_section_sorts_by_last_watched_by_anyone() {
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;
        let viewer_id = user_id(&server, "viewer@test.com").await;
        let admin_id: Uuid =
            sqlx::query_scalar("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
                .fetch_one(&server.pool)
                .await
                .unwrap();
        for (title, watched) in [
            ("Alpha", vec![(admin_id, OLD), (viewer_id, NEW)]),
            ("Bravo", vec![(admin_id, MID)]),
            ("Charlie", vec![]),
        ] {
            let id = kind.create(&server, title).await;
            kind.add_file(&server, id, title, 100, NEW).await;
            for (user, at) in watched {
                watch(&server, kind, id, user, at).await;
            }
        }
        kind.create(&server, "No files").await;

        let items = walk(&server, kind, "watched_asc").await;
        assert_eq!(
            titles(&items),
            ["Charlie", "Bravo", "Alpha", "No files"],
            "{kind:?}"
        );
        assert!(items[0]["last_watched"].is_null(), "{kind:?}");
        assert!(
            items[1]["last_watched"]
                .as_str()
                .unwrap()
                .starts_with("2015"),
            "{kind:?}"
        );
        let items = walk(&server, kind, "watched_desc").await;
        assert_eq!(
            titles(&items),
            ["Alpha", "Bravo", "Charlie", "No files"],
            "{kind:?}"
        );

        // What others watched is not a viewer's to see, in the dates or in the order.
        let resp = viewer
            .get(&format!("{}?sort=watched_desc", kind.path()))
            .await;
        resp.assert_ok();
        let page: Value = resp.json();
        let items = page["items"].as_array().unwrap();
        assert_eq!(items[0]["title"], "Alpha", "{kind:?}");
        assert!(
            items
                .iter()
                .filter(|i| i["last_watched"].is_string())
                .count()
                == 1,
            "{kind:?}"
        );
    }
}

#[tokio::test]
async fn stacked_orders_group_by_band_then_sort_within_it() {
    const GB: i64 = 1 << 30;
    for kind in LIBRARY_KINDS {
        let server = TestServer::start_api_only().await;
        let later_old = datetime!(2010-11-01 0:00 UTC);
        for (title, size, mtime) in [
            ("Alpha", 5 * GB, OLD),
            ("Bravo", 7 * GB, later_old),
            ("Charlie", 9 * GB, NEW),
            ("Delta", GB, NEW),
        ] {
            let id = kind.create(&server, title).await;
            kind.add_file(&server, id, title, size, mtime).await;
        }
        for (sort, expected) in [
            (
                "file_date_asc,size_desc",
                ["Bravo", "Alpha", "Charlie", "Delta"],
            ),
            (
                "size_desc,file_date_asc",
                ["Charlie", "Alpha", "Bravo", "Delta"],
            ),
            (
                "watched_asc,size_desc",
                ["Charlie", "Bravo", "Alpha", "Delta"],
            ),
            (
                "watched_asc,file_date_asc,size_asc",
                ["Alpha", "Bravo", "Delta", "Charlie"],
            ),
        ] {
            let items = walk(&server, kind, sort).await;
            assert_eq!(titles(&items), expected, "{kind:?} sort={sort}");
        }
    }
}

//! Watched state and resume positions syncing both ways between kobbler profiles and the
//! Plex Home users they are linked to.

use crate::common::plex_mock::*;
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

async fn link(
    server: &TestServer,
    user_id: Uuid,
    plex_user_id: i64,
    pin: Option<&str>,
) -> TestResponse {
    server
        .admin_client()
        .put_json(
            &format!("/api/v1/admin/plex/links/{user_id}"),
            &json!({ "plex_user_id": plex_user_id, "pin": pin }),
        )
        .await
}

async fn status(server: &TestServer) -> Value {
    let resp = server.admin_client().get("/api/v1/admin/plex").await;
    resp.assert_ok();
    resp.json()
}

async fn add_movie(server: &TestServer, title: &str, file: &str, tmdb: &str) -> Uuid {
    let id = LibraryKind::Movie.create(server, title).await;
    sqlx::query(
        "UPDATE movies SET identifiers = jsonb_build_object('tmdb_id', $2::text) WHERE id = $1",
    )
    .bind(id)
    .bind(tmdb)
    .execute(&server.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO movie_files (id, movie_id, file_path, format) VALUES ($1, $2, $3, 'mkv')",
    )
    .bind(Uuid::now_v7())
    .bind(id)
    .bind(file)
    .execute(&server.pool)
    .await
    .unwrap();
    id
}

/// A one-season show with `files.len()` episodes, numbered from 1.
async fn add_show(server: &TestServer, title: &str, tvdb: &str, files: &[&str]) -> Vec<Uuid> {
    let show = LibraryKind::Show.create(server, title).await;
    sqlx::query(
        "UPDATE tv_shows SET identifiers = jsonb_build_object('tvdb_id', $2::text) WHERE id = $1",
    )
    .bind(show)
    .bind(tvdb)
    .execute(&server.pool)
    .await
    .unwrap();
    let season: Uuid = sqlx::query_scalar(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order)
         VALUES ($1, $2, '1', 1) RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(show)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    let mut episodes = Vec::new();
    for (n, file) in files.iter().enumerate() {
        let episode = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order)
             VALUES ($1, $2, $3, $4)",
        )
        .bind(episode)
        .bind(season)
        .bind((n + 1).to_string())
        .bind(i32::try_from(n + 1).unwrap())
        .execute(&server.pool)
        .await
        .unwrap();
        link_episode_file(server, &[episode], file).await;
        episodes.push(episode);
    }
    episodes
}

async fn movie_state(
    server: &TestServer,
    user: Uuid,
    movie: Uuid,
) -> Option<(bool, Option<i32>, String)> {
    sqlx::query_as(
        "SELECT watched, position_seconds, source FROM movie_watch_states WHERE user_id = $1 AND movie_id = $2",
    )
    .bind(user)
    .bind(movie)
    .fetch_optional(&server.pool)
    .await
    .unwrap()
}

async fn episode_watched(server: &TestServer, user: Uuid, episode: Uuid) -> bool {
    sqlx::query_scalar(
        "SELECT COALESCE((SELECT watched FROM tv_watch_states WHERE user_id = $1 AND episode_id = $2), FALSE)",
    )
    .bind(user)
    .bind(episode)
    .fetch_one(&server.pool)
    .await
    .unwrap()
}

async fn set_movie_watched(server: &TestServer, movie: Uuid, watched: bool) {
    server
        .admin_client()
        .put_json(
            &format!("/api/v1/admin/movies/{movie}/watch-state"),
            &json!({ "watched": watched }),
        )
        .await
        .assert_ok();
}

#[tokio::test]
async fn linking_fetches_each_persons_own_server_token() {
    let (server, mock) = connected_server().await;
    let owner = get_admin_user_id(&server).await;
    let kid = create_user_with_role(&server, "kid@test.local", "viewer").await;

    let s = status(&server).await;
    assert_eq!(s["server"]["machine_id"], MACHINE_ID);
    assert!(
        s["server"]["webhook_path"]
            .as_str()
            .unwrap()
            .starts_with("/api/v1/plex/webhook/")
    );
    assert_eq!(s["plex_users"].as_array().unwrap().len(), 3);

    link(&server, owner, OWNER, None).await.assert_ok();
    link(&server, kid, PROTECTED, Some("0000"))
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    link(&server, kid, PROTECTED, None)
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    link(&server, kid, PROTECTED, Some(PROTECTED_PIN))
        .await
        .assert_ok();
    link(&server, kid, 999, None)
        .await
        .assert_status(StatusCode::NOT_FOUND);

    let tokens: Vec<(Uuid, i64, String)> = sqlx::query_as(
        "SELECT user_id, plex_account_id, token FROM plex_links ORDER BY plex_user_id",
    )
    .fetch_all(&server.pool)
    .await
    .unwrap();
    assert_eq!(
        tokens,
        vec![
            (owner, 1, ADMIN_TOKEN.to_string()),
            (kid, PROTECTED, PROTECTED_SERVER_TOKEN.to_string()),
        ]
    );

    let links = status(&server).await["links"].as_array().unwrap().clone();
    assert_eq!(links.len(), 2);
    assert!(
        links.iter().all(|l| l.get("token").is_none()),
        "tokens leaked: {links:?}"
    );
    assert!(links.iter().any(|l| l["plex_title"] == "Dark eye"));

    server
        .admin_client()
        .delete(&format!("/api/v1/admin/plex/links/{kid}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert_eq!(status(&server).await["links"].as_array().unwrap().len(), 1);

    let viewer = create_user_client(&server, "viewer@test.local", "viewer").await;
    viewer
        .get("/api/v1/admin/plex")
        .await
        .assert_status(StatusCode::FORBIDDEN);
    viewer
        .put_json(
            &format!("/api/v1/admin/plex/links/{kid}"),
            &json!({ "plex_user_id": OPEN }),
        )
        .await
        .assert_status(StatusCode::FORBIDDEN);

    server
        .admin_client()
        .put_json(
            "/api/v1/admin/plex/server",
            &json!({ "base_url": mock.uri(), "token": "not-the-token" }),
        )
        .await
        .assert_status(StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn sync_carries_watches_and_positions_both_ways() {
    let (server, mock) = connected_server().await;
    let owner = get_admin_user_id(&server).await;
    link(&server, owner, OWNER, None).await.assert_ok();

    let seen_here = add_movie(&server, "Seen Here", "/media/seen-here.mkv", "1").await;
    let seen_there = add_movie(&server, "Seen There", "/media/seen-there.mkv", "2").await;
    let halfway = add_movie(&server, "Halfway", "/media/halfway.mkv", "3").await;
    let elsewhere = add_movie(&server, "Elsewhere", "/media/elsewhere.mkv", "4").await;
    let untouched = add_movie(&server, "Untouched", "/media/untouched.mkv", "5").await;
    let abandoned = add_movie(&server, "Abandoned", "/media/abandoned.mkv", "6").await;
    let episodes = add_show(
        &server,
        "Show",
        "77",
        &[
            "/media/show/s01e01.mkv",
            "/media/show/s01e02.mkv",
            "/media/show/s01e03.mkv",
        ],
    )
    .await;
    set_movie_watched(&server, seen_here, true).await;

    let library = PlexLibrary {
        movies: vec![
            movie("11", "/media/seen-here.mkv", &[]),
            watched(movie("12", "/media/seen-there.mkv", &[]), 3),
            part_watched(movie("13", "/media/halfway.mkv", &[]), 1200, 1),
            watched(movie("14", "/plex/elsewhere.mkv", &["tmdb://4"]), 2),
            movie("15", "/media/untouched.mkv", &[]),
            watched(movie("16", "/media/not-in-kobbler.mkv", &[]), 1),
            part_watched(movie("17", "/media/abandoned.mkv", &[]), 900, 2),
        ],
        shows: vec![show("50", &["tvdb://77"])],
        episodes: vec![
            watched(episode("51", "50", 1, 1, "/media/show/s01e01.mkv"), 5),
            watched(episode("52", "50", 1, 2, "/plex/show/2.mkv"), 4),
            episode("53", "50", 1, 3, "/media/show/s01e03.mkv"),
        ],
    };
    serve(&mock, ADMIN_TOKEN, &library).await;
    let summary = run_sync(&server).await;
    assert_eq!(summary["errors"], json!([]), "{summary}");
    assert_eq!(summary["unmatched"], 1);

    assert_eq!(
        timeline_calls(&mock).await,
        vec![("/:/scrobble".into(), "11".into(), ADMIN_TOKEN.into(), None)]
    );
    assert_eq!(
        movie_state(&server, owner, seen_there).await,
        Some((true, None, "plex".into()))
    );
    assert_eq!(
        movie_state(&server, owner, halfway).await,
        Some((false, Some(1200), "plex".into()))
    );
    assert_eq!(
        movie_state(&server, owner, elsewhere).await,
        Some((true, None, "plex".into()))
    );
    assert_eq!(movie_state(&server, owner, untouched).await, None);
    assert_eq!(
        movie_state(&server, owner, abandoned).await,
        Some((false, Some(900), "plex".into()))
    );
    assert!(episode_watched(&server, owner, episodes[0]).await);
    assert!(
        episode_watched(&server, owner, episodes[1]).await,
        "matched by show guid and number"
    );
    assert!(!episode_watched(&server, owner, episodes[2]).await);

    // Plex now shows what the first sync left behind, then each side changes something.
    let mut library = library;
    library.movies[0] = watched(movie("11", "/media/seen-here.mkv", &[]), 0);
    serve(&mock, ADMIN_TOKEN, &library).await;
    assert_eq!(
        run_sync(&server).await["to_plex"],
        0,
        "nothing changed, nothing to push"
    );
    assert!(timeline_calls(&mock).await.is_empty());

    library.movies[1] = movie("12", "/media/seen-there.mkv", &[]);
    library.episodes[2] = watched(episode("53", "50", 1, 3, "/media/show/s01e03.mkv"), 0);
    serve(&mock, ADMIN_TOKEN, &library).await;
    set_movie_watched(&server, seen_here, false).await;
    sqlx::query(
        "UPDATE movie_watch_states SET position_seconds = NULL, updated_at = NOW() WHERE movie_id = $1",
    )
    .bind(abandoned)
    .execute(&server.pool)
    .await
    .unwrap();
    server
        .admin_client()
        .patch_json(
            &format!("/api/v1/admin/movies/{halfway}/watch-state/position"),
            &json!({ "position_seconds": 2400 }),
        )
        .await
        .assert_ok();

    let summary = run_sync(&server).await;
    assert_eq!(summary["errors"], json!([]), "{summary}");
    let mut calls = timeline_calls(&mock).await;
    calls.sort();
    assert_eq!(
        calls,
        vec![
            (
                "/:/progress".into(),
                "13".into(),
                ADMIN_TOKEN.into(),
                Some("2400000".into())
            ),
            (
                "/:/unscrobble".into(),
                "11".into(),
                ADMIN_TOKEN.into(),
                None
            ),
            (
                "/:/unscrobble".into(),
                "17".into(),
                ADMIN_TOKEN.into(),
                None
            ),
        ]
    );
    assert_eq!(
        movie_state(&server, owner, seen_there).await,
        Some((false, None, "plex".into()))
    );
    assert!(episode_watched(&server, owner, episodes[2]).await);
    assert!(
        episode_watched(&server, owner, episodes[0]).await,
        "an unchanged watch stays"
    );
}

/// The sync runs every half minute over the whole library, so a run that finds nothing new must
/// not write every title's agreed state again.
#[tokio::test]
async fn a_sync_rewrites_only_the_agreed_states_that_changed() {
    let (server, mock) = connected_server().await;
    let owner = get_admin_user_id(&server).await;
    link(&server, owner, OWNER, None).await.assert_ok();
    let kept = add_movie(&server, "Kept", "/media/kept.mkv", "1").await;
    let moved = add_movie(&server, "Moved", "/media/moved.mkv", "2").await;
    let dropped = add_movie(&server, "Dropped", "/media/dropped.mkv", "3").await;
    let episodes = add_show(&server, "Show", "77", &["/media/show/s01e01.mkv"]).await;
    let mut library = PlexLibrary {
        movies: vec![
            watched(movie("11", "/media/kept.mkv", &[]), 3),
            part_watched(movie("12", "/media/moved.mkv", &[]), 1200, 2),
            watched(movie("13", "/media/dropped.mkv", &[]), 2),
        ],
        shows: vec![show("50", &["tvdb://77"])],
        episodes: vec![watched(
            episode("51", "50", 1, 1, "/media/show/s01e01.mkv"),
            5,
        )],
    };
    // The transaction that last wrote each title's agreed state.
    let written = async || -> std::collections::HashMap<Uuid, String> {
        sqlx::query_as::<_, (Uuid, String)>(
            "SELECT COALESCE(movie_id, episode_id), xmin::text FROM plex_sync_baselines",
        )
        .fetch_all(&server.pool)
        .await
        .unwrap()
        .into_iter()
        .collect()
    };

    serve(&mock, ADMIN_TOKEN, &library).await;
    run_sync(&server).await;
    let first = written().await;
    assert_eq!(first.len(), 4);
    run_sync(&server).await;
    assert_eq!(written().await, first, "nothing changed, nothing to write");

    library.movies[1] = part_watched(movie("12", "/media/moved.mkv", &[]), 2400, 0);
    library.movies[2] = movie("13", "/media/dropped.mkv", &[]);
    serve(&mock, ADMIN_TOKEN, &library).await;
    run_sync(&server).await;
    let last = written().await;
    assert_eq!(last.get(&kept), first.get(&kept));
    assert_eq!(last.get(&episodes[0]), first.get(&episodes[0]));
    assert_ne!(last.get(&moved), first.get(&moved));
    assert!(!last.contains_key(&dropped));
}

#[tokio::test]
async fn each_profile_syncs_with_its_own_plex_account() {
    let (server, mock) = connected_server().await;
    let kid = create_user_with_role(&server, "kid@test.local", "viewer").await;
    link(&server, kid, PROTECTED, Some(PROTECTED_PIN))
        .await
        .assert_ok();
    let film = add_movie(&server, "Film", "/media/film.mkv", "9").await;

    serve(
        &mock,
        PROTECTED_SERVER_TOKEN,
        &PlexLibrary {
            movies: vec![watched(movie("21", "/media/film.mkv", &[]), 1)],
            ..Default::default()
        },
    )
    .await;
    let summary = run_sync(&server).await;
    assert_eq!(summary["errors"], json!([]), "{summary}");
    assert_eq!(
        movie_state(&server, kid, film).await,
        Some((true, None, "plex".into()))
    );
    let admin = get_admin_user_id(&server).await;
    assert_eq!(movie_state(&server, admin, film).await, None);
}

#[tokio::test]
async fn webhook_needs_the_secret_and_a_known_payload() {
    let (server, _mock) = connected_server().await;
    let path = status(&server).await["server"]["webhook_path"]
        .as_str()
        .unwrap()
        .to_string();
    let client = TestClient::new(&server.api_url);
    let form = |event: &str| {
        reqwest::multipart::Form::new().text(
            "payload",
            json!({ "event": event, "Account": { "id": 1, "title": "owner" } }).to_string(),
        )
    };

    client
        .post_multipart("/api/v1/plex/webhook/wrong", form("media.stop"))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    client
        .post_multipart(&path, form("media.stop"))
        .await
        .assert_ok();
    client
        .post_multipart(&path, form("media.play"))
        .await
        .assert_ok();
    client
        .post_multipart(
            &path,
            reqwest::multipart::Form::new().text("payload", "not json"),
        )
        .await
        .assert_status(StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn every_plex_copy_of_a_title_syncs() {
    let (server, mock) = connected_server().await;
    let owner = get_admin_user_id(&server).await;
    link(&server, owner, OWNER, None).await.assert_ok();
    let film = add_movie(&server, "Film", "/media/film.mkv", "8").await;
    let episodes = add_show(&server, "Show", "88", &["/media/show/1.mkv"]).await;

    let library = PlexLibrary {
        movies: vec![
            movie("31", "/media/film.mkv", &[]),
            watched(movie("32", "/plex/4k/film.mkv", &["tmdb://8"]), 1),
        ],
        shows: vec![show("60", &["tvdb://88"]), show("70", &["tvdb://88"])],
        episodes: vec![
            part_watched(episode("61", "60", 1, 1, "/media/show/1.mkv"), 300, 3),
            part_watched(episode("71", "70", 1, 1, "/plex/other/1.mkv"), 600, 1),
        ],
    };
    serve(&mock, ADMIN_TOKEN, &library).await;
    let summary = run_sync(&server).await;
    assert_eq!(summary["errors"], json!([]), "{summary}");

    assert_eq!(
        movie_state(&server, owner, film).await,
        Some((true, None, "plex".into())),
        "the copy watched in Plex counts"
    );
    let position: Option<i32> = sqlx::query_scalar(
        "SELECT position_seconds FROM tv_watch_states WHERE user_id = $1 AND episode_id = $2",
    )
    .bind(owner)
    .bind(episodes[0])
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert_eq!(position, Some(600), "the most recently played copy wins");
    let mut calls = timeline_calls(&mock).await;
    calls.sort();
    assert_eq!(
        calls,
        vec![
            (
                "/:/progress".into(),
                "61".into(),
                ADMIN_TOKEN.into(),
                Some("600000".into())
            ),
            ("/:/scrobble".into(), "31".into(), ADMIN_TOKEN.into(), None),
        ],
        "the other copies catch up"
    );
}

async fn age_link(server: &TestServer, column: &'static str, minutes: i32) {
    let sql = match column {
        "changed_at" => "UPDATE plex_links SET changed_at = changed_at - make_interval(mins => $1)",
        "last_synced_at" => {
            "UPDATE plex_links SET last_synced_at = last_synced_at - make_interval(mins => $1)"
        }
        _ => unreachable!(),
    };
    sqlx::query(sql)
        .bind(minutes)
        .execute(&server.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn kobbler_changes_reach_plex_once_they_settle() {
    let (server, mock) = connected_server().await;
    let owner = get_admin_user_id(&server).await;
    link(&server, owner, OWNER, None).await.assert_ok();
    let film = add_movie(&server, "Film", "/media/film.mkv", "8").await;
    let other = add_movie(&server, "Other", "/media/other.mkv", "9").await;
    let library = PlexLibrary {
        movies: vec![
            movie("41", "/media/film.mkv", &[]),
            watched(movie("42", "/media/other.mkv", &[]), 1),
        ],
        ..Default::default()
    };
    serve(&mock, ADMIN_TOKEN, &library).await;
    assert_eq!(run_sync(&server).await["to_kobbler"], 1);
    assert_eq!(
        run_due_sync(&server).await["links"],
        0,
        "Plex's own changes, written here, are nothing to send back"
    );

    set_movie_watched(&server, film, true).await;
    assert_eq!(
        run_due_sync(&server).await["links"],
        0,
        "waits for the change to settle"
    );
    age_link(&server, "changed_at", 1).await;
    let summary = run_due_sync(&server).await;
    assert_eq!(summary["links"], 1, "{summary}");
    assert_eq!(
        timeline_calls(&mock).await,
        vec![("/:/scrobble".into(), "41".into(), ADMIN_TOKEN.into(), None)]
    );
    assert_eq!(
        run_due_sync(&server).await["links"],
        0,
        "nothing left to send"
    );

    sqlx::query("DELETE FROM movie_watch_states WHERE movie_id = $1")
        .bind(other)
        .execute(&server.pool)
        .await
        .unwrap();
    age_link(&server, "changed_at", 1).await;
    serve(&mock, ADMIN_TOKEN, &library).await;
    assert_eq!(
        run_due_sync(&server).await["links"],
        1,
        "a removal is a change too"
    );
    assert_eq!(
        timeline_calls(&mock).await,
        vec![(
            "/:/unscrobble".into(),
            "42".into(),
            ADMIN_TOKEN.into(),
            None
        )]
    );

    age_link(&server, "last_synced_at", 11).await;
    assert_eq!(
        run_due_sync(&server).await["links"],
        1,
        "everyone gets a full sync every ten minutes"
    );
}

#[tokio::test]
async fn plex_history_keeps_when_it_happened() {
    let (server, mock) = connected_server().await;
    let owner = get_admin_user_id(&server).await;
    link(&server, owner, OWNER, None).await.assert_ok();
    let old_show = add_show(
        &server,
        "Old Show",
        "91",
        &["/media/old/1.mkv", "/media/old/2.mkv", "/media/old/3.mkv"],
    )
    .await;
    let new_show = add_show(
        &server,
        "New Show",
        "92",
        &["/media/new/1.mkv", "/media/new/2.mkv"],
    )
    .await;
    let old_movie = add_movie(&server, "Old Movie", "/media/old-movie.mkv", "93").await;
    let new_movie = add_movie(&server, "New Movie", "/media/new-movie.mkv", "94").await;

    serve(
        &mock,
        ADMIN_TOKEN,
        &PlexLibrary {
            movies: vec![
                part_watched(movie("81", "/media/old-movie.mkv", &[]), 1200, 400),
                part_watched(movie("82", "/media/new-movie.mkv", &[]), 1200, 2),
            ],
            shows: vec![show("70", &["tvdb://91"]), show("75", &["tvdb://92"])],
            episodes: vec![
                watched(episode("71", "70", 1, 1, "/media/old/1.mkv"), 401),
                part_watched(episode("72", "70", 1, 2, "/media/old/2.mkv"), 600, 400),
                watched(episode("76", "75", 1, 1, "/media/new/1.mkv"), 2),
            ],
        },
    )
    .await;
    let summary = run_sync(&server).await;
    assert_eq!(summary["errors"], json!([]), "{summary}");

    let watch_next: Vec<String> = server
        .admin_client()
        .get("/api/v1/admin/discover")
        .await
        .json::<Value>()["watch_next"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["media_id"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(
        watch_next,
        vec![new_movie.to_string(), new_show[1].to_string()],
        "titles last played in Plex a year ago are not up next"
    );
    assert!(!watch_next.contains(&old_show[1].to_string()));
    assert!(!watch_next.contains(&old_movie.to_string()));
}

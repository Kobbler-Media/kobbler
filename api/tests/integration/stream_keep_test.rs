use crate::common::debrid_rig::*;
use crate::common::debrid_upstream::{UpstreamPlan, WholeBody};
use crate::common::*;
use api::jobs::handlers::DebridKeepHandler;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

async fn episode(rig: &Rig) -> Uuid {
    let (show, season, episode) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO tv_shows (id, title, year) VALUES ($1, 'Kept Show', 2024)")
        .bind(show)
        .execute(&rig.server.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_monitored, is_special)
         VALUES ($1, $2, '1', 1, TRUE, FALSE)",
    )
    .bind(season)
    .bind(show)
    .execute(&rig.server.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title)
         VALUES ($1, $2, '3', 3, 'The Kept One')",
    )
    .bind(episode)
    .bind(season)
    .execute(&rig.server.pool)
    .await
    .unwrap();
    episode
}

fn keep_url(session: Uuid) -> String {
    format!("/api/v1/admin/stream/{session}/keep")
}

async fn keep(rig: &Rig, session: Uuid) -> Value {
    let resp = rig
        .server
        .admin_client()
        .post_json(&keep_url(session), &json!({}))
        .await;
    resp.assert_status(StatusCode::ACCEPTED);
    resp.json()
}

async fn keep_status(rig: &Rig, session: Uuid) -> TestResponse {
    rig.server.admin_client().get(&keep_url(session)).await
}

async fn run_keep_jobs(rig: &Rig) {
    let handler = DebridKeepHandler::new(rig.server.app_state.clone());
    rig.server.process_pending_jobs(&handler).await;
}

async fn library_file(rig: &Rig, media_type: &str, media_id: Uuid) -> Option<String> {
    let sql = match media_type {
        "movie" => "SELECT file_path FROM movie_files WHERE movie_id = $1",
        _ => {
            "SELECT f.file_path FROM tv_episode_files f
             JOIN tv_episode_file_episodes l ON l.episode_file_id = f.id
             WHERE l.episode_id = $1"
        }
    };
    sqlx::query_scalar(sql)
        .bind(media_id)
        .fetch_optional(&rig.server.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn keeping_a_stream_imports_it_as_a_library_file() {
    enum Download {
        Finished,
        StoppedByTheReaper,
    }
    let cases = [
        ("movie", Download::Finished),
        ("movie", Download::StoppedByTheReaper),
        ("episode", Download::Finished),
    ];
    for (i, (media_type, download)) in cases.into_iter().enumerate() {
        let mut plan = UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec());
        if matches!(download, Download::StoppedByTheReaper) {
            plan.whole = WholeBody::Stall { first: 20_000 };
        }
        let rig = Rig::start(plan, "film.mkv").await;
        let lib = rig.media_roots().await;
        let media_id = match media_type {
            "movie" => rig.movie().await,
            _ => episode(&rig).await,
        };
        let hash = format!("keephash{i}");
        let mut body = rig.resolve_body(&hash, media_id, direct_play_caps());
        body["media_type"] = json!(media_type);
        let session = session_id_of(&rig.resolve_with(&body).await);
        match download {
            Download::Finished => rig.wait_for_complete(&hash).await,
            Download::StoppedByTheReaper => {
                rig.wait_for_local(&hash, 20_000).await;
                let live = rig
                    .server
                    .app_state
                    .playback_sessions
                    .get(&session)
                    .unwrap();
                live.download_cancel.as_ref().unwrap().cancel();
            }
        }

        let queued = keep(&rig, session).await;
        assert!(queued["job_id"].is_string(), "{queued}");
        assert_eq!(queued["state"], "queued", "{queued}");
        run_keep_jobs(&rig).await;

        let status: Value = keep_status(&rig, session).await.json();
        assert_eq!(
            status,
            json!({ "state": "done", "progress": 1.0 }),
            "{media_type}"
        );
        let kept = library_file(&rig, media_type, media_id)
            .await
            .unwrap_or_else(|| panic!("{media_type}: no library file"));
        assert!(
            kept.starts_with(&lib.path().to_string_lossy().to_string()),
            "{kept}"
        );
        assert!(std::fs::read(&kept).unwrap() == ITA_ENG_FIXTURE);
        assert!(
            !rig.cache_file(&hash).exists(),
            "the cache copy stayed behind"
        );
        let cache_rows: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM debrid_cache_files WHERE release_key = $1")
                .bind(&hash)
                .fetch_one(&rig.server.pool)
                .await
                .unwrap();
        assert_eq!(cache_rows, 0);

        let played = play(&rig.server, session, "bytes=0-").await;
        assert!(played.body == ITA_ENG_FIXTURE, "the session lost its file");

        let again = keep(&rig, session).await;
        assert_eq!(again["job_id"], queued["job_id"], "keep is idempotent");
        assert_eq!(again["state"], "done");
    }
}

#[tokio::test]
async fn a_failed_keep_says_why_and_can_be_retried() {
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    let _lib = rig.media_roots().await;
    let movie = rig.movie().await;
    let session = session_id_of(
        &rig.resolve_with(&rig.resolve_body("failkeep", movie, direct_play_caps()))
            .await,
    );
    keep_status(&rig, session)
        .await
        .assert_status(StatusCode::NOT_FOUND);
    rig.wait_for_complete("failkeep").await;
    sqlx::query("DELETE FROM movies WHERE id = $1")
        .bind(movie)
        .execute(&rig.server.pool)
        .await
        .unwrap();

    let first = keep(&rig, session).await;
    run_keep_jobs(&rig).await;
    let status: Value = keep_status(&rig, session).await.json();
    assert_eq!(status["state"], "failed", "{status}");
    assert!(status["error"].is_string(), "{status}");

    let retry = keep(&rig, session).await;
    assert_eq!(retry["state"], "queued");
    assert_ne!(retry["job_id"], first["job_id"]);
}

/// The id `stream/recent` lists is the one keep takes.
#[tokio::test]
async fn keep_takes_the_id_recent_streams_list() {
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    let session = rig.resolve("recentkeep").await;
    let recent: Value = rig
        .server
        .admin_client()
        .get("/api/v1/admin/stream/recent")
        .await
        .json();
    let listed: Uuid = recent["sessions"]
        .as_array()
        .and_then(|sessions| sessions.first())
        .and_then(|item| item["id"].as_str())
        .unwrap_or_else(|| panic!("{recent}"))
        .parse()
        .unwrap();
    assert_eq!(listed, session);
    keep(&rig, listed).await;
}

fn want_url(media_type: &str, media_id: Uuid) -> String {
    match media_type {
        "movie" => format!("/api/v1/admin/movies/{media_id}/want"),
        _ => format!("/api/v1/admin/tv/episodes/{media_id}/want"),
    }
}

/// The searches the want sent, by the job it published.
async fn want(rig: &Rig, media_type: &str, media_id: Uuid, query: &str) -> usize {
    let tip = stream_tip(&rig.server).await;
    rig.server
        .admin_client()
        .post_json(
            &format!("{}{query}", want_url(media_type, media_id)),
            &json!({}),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    searches_since(rig, tip, media_type, media_id).await
}

async fn searches_since(rig: &Rig, tip: u64, media_type: &str, media_id: Uuid) -> usize {
    let job_type = if media_type == "movie" {
        "movie_want"
    } else {
        "tv_want"
    };
    jobs_of_type_since(&rig.server, tip, "kobbler", job_type)
        .await
        .iter()
        .filter(|p| p.to_string().contains(&media_id.to_string()))
        .count()
}

async fn streamed(rig: &Rig, media_type: &str, hash: &str) -> Uuid {
    let media_id = match media_type {
        "movie" => rig.movie().await,
        _ => episode(rig).await,
    };
    let mut body = rig.resolve_body(hash, media_id, direct_play_caps());
    body["media_type"] = json!(media_type);
    rig.resolve_with(&body).await;
    rig.wait_for_complete(hash).await;
    media_id
}

#[tokio::test]
async fn wanting_a_streamed_title_keeps_its_cached_file_instead_of_searching() {
    for media_type in ["movie", "episode"] {
        let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
        let lib = rig.media_roots().await;
        let media_id = streamed(&rig, media_type, &format!("wantkeep{media_type}")).await;

        assert_eq!(
            want(&rig, media_type, media_id, "").await,
            0,
            "{media_type}"
        );
        run_keep_jobs(&rig).await;

        let kept = library_file(&rig, media_type, media_id)
            .await
            .unwrap_or_else(|| panic!("{media_type}: no library file"));
        assert!(
            kept.starts_with(&lib.path().to_string_lossy().to_string()),
            "{kept}"
        );
    }
}

#[tokio::test]
async fn a_regrab_searches_even_when_a_stream_is_cached() {
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    let _lib = rig.media_roots().await;
    let movie = streamed(&rig, "movie", "regrabkeep").await;
    assert_eq!(want(&rig, "movie", movie, "?additional_copy=true").await, 1);
}

#[tokio::test]
async fn a_want_whose_keep_fails_searches_instead() {
    use std::os::unix::fs::PermissionsExt;
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    let lib = rig.media_roots().await;
    let movie = streamed(&rig, "movie", "wantkeepfails").await;
    assert_eq!(want(&rig, "movie", movie, "").await, 0);

    let movies = lib.path().join("movie");
    std::fs::create_dir_all(&movies).unwrap();
    std::fs::set_permissions(&movies, std::fs::Permissions::from_mode(0o555)).unwrap();
    let tip = stream_tip(&rig.server).await;
    run_keep_jobs(&rig).await;
    std::fs::set_permissions(&movies, std::fs::Permissions::from_mode(0o755)).unwrap();
    let state: String = sqlx::query_scalar(
        "SELECT k.state FROM debrid_keeps k
         JOIN debrid_stream_sessions s ON s.id = k.session_id WHERE s.media_id = $1",
    )
    .bind(movie)
    .fetch_one(&rig.server.pool)
    .await
    .unwrap();
    assert_eq!(state, "failed");
    assert_eq!(searches_since(&rig, tip, "movie", movie).await, 1);
}

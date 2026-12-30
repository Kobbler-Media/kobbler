//! An episode without a library file stays off Up Next until a release of it is downloaded,
//! and a scheduled watch downloads the one each viewer is up to.

use crate::common::debrid_rig::*;
use crate::common::*;
use crate::dashboard_test::{get_discover, mark_watched};
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::debrid_download_ahead::DebridDownloadAheadHandler;
use kobbler_jobs::handlers::debrid_new_episode_watch::DebridNewEpisodeWatchHandler;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

const AHEAD_JOB: &str = "debrid_download_ahead";

async fn exec(server: &TestServer, sql: &'static str, id: Uuid, n: i32) {
    sqlx::query(sql)
        .bind(id)
        .bind(n)
        .execute(&server.pool)
        .await
        .unwrap();
}

pub(crate) async fn aired_days_ago(server: &TestServer, episode: Uuid, days: i32) {
    exec(
        server,
        "UPDATE tv_episodes SET air_date = CURRENT_DATE - $2 WHERE id = $1",
        episode,
        days,
    )
    .await;
}

pub(crate) async fn watched_days_ago(server: &TestServer, episode: Uuid, days: i32) {
    mark_watched(server, episode).await;
    exec(
        server,
        "UPDATE tv_watch_states SET watched_at = NOW() - make_interval(days => $2),
                                    updated_at = NOW() - make_interval(days => $2)
         WHERE episode_id = $1",
        episode,
        days,
    )
    .await;
}

/// Episode 1 watched three days ago, episode 2 out since yesterday, episode 3 unaired.
pub(crate) async fn caught_up(server: &TestServer) -> Vec<Uuid> {
    let episodes = season_of(server, 3).await;
    aired_days_ago(server, episodes[0], 10).await;
    aired_days_ago(server, episodes[1], 1).await;
    aired_days_ago(server, episodes[2], -6).await;
    watched_days_ago(server, episodes[0], 3).await;
    episodes
}

pub(crate) async fn cached_release(
    server: &TestServer,
    episode: Uuid,
    release_key: &str,
    complete: bool,
) {
    cached_copy(server, "episode", episode, release_key, complete).await;
}

pub(crate) async fn cached_copy(
    server: &TestServer,
    media_type: &str,
    media_id: Uuid,
    release_key: &str,
    complete: bool,
) {
    let path = format!("/cache/{release_key}/ep.mkv");
    sqlx::query(
        "INSERT INTO debrid_stream_sessions
            (id, user_id, media_type, media_id, release_title, release_key, debrid_provider,
             filename, filesize, cache_path)
         SELECT $1, id, $5, $2, 'Release', $3, 'realdebrid', 'ep.mkv', 1, $4
         FROM users WHERE role = 'admin' LIMIT 1",
    )
    .bind(Uuid::now_v7())
    .bind(media_id)
    .bind(release_key)
    .bind(&path)
    .bind(media_type)
    .execute(&server.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO debrid_cache_files (file_path, file_size, expires_at, release_key, filename,
                                         completed_at)
         VALUES ($1, 1, NOW() + INTERVAL '1 day', $2, 'ep.mkv',
                 CASE WHEN $3 THEN NOW() END)",
    )
    .bind(&path)
    .bind(release_key)
    .bind(complete)
    .execute(&server.pool)
    .await
    .unwrap();
}

pub(crate) async fn up_next(server: &TestServer) -> Vec<String> {
    get_discover(server).await["watch_next"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["media_id"].as_str().unwrap().to_string())
        .collect()
}

pub(crate) async fn queued(server: &TestServer) -> Vec<Value> {
    sqlx::query_scalar("SELECT payload FROM job_status WHERE job_type = $1 ORDER BY created_at")
        .bind(AHEAD_JOB)
        .fetch_all(&server.pool)
        .await
        .unwrap()
}

pub(crate) async fn with_kobload(server: &TestServer) {
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "kobload_base_url": "http://127.0.0.1:9", "kobload_api_key": "k" }),
        )
        .await
        .assert_ok();
}

pub(crate) async fn watch(server: &TestServer) {
    DebridNewEpisodeWatchHandler::new(server.app_state.clone())
        .execute(Uuid::now_v7(), json!({}), CancellationToken::new())
        .await
        .unwrap();
}

#[tokio::test]
async fn a_new_episode_waits_off_up_next_until_its_download_completes() {
    let server = TestServer::start_api_only().await;
    let episodes = caught_up(&server).await;
    let ep2 = episodes[1].to_string();

    assert!(
        !up_next(&server).await.contains(&ep2),
        "shown with nothing cached"
    );

    cached_release(&server, episodes[1], "partial", false).await;
    assert!(
        !up_next(&server).await.contains(&ep2),
        "shown while the download is unfinished"
    );

    cached_release(&server, episodes[1], "whole", true).await;
    assert_eq!(up_next(&server).await, vec![ep2]);
}

#[tokio::test]
async fn a_cached_new_episode_shows_on_its_release_day() {
    let server = TestServer::start_api_only().await;
    let episodes = caught_up(&server).await;
    aired_days_ago(&server, episodes[1], 0).await;
    cached_release(&server, episodes[1], "today", true).await;

    assert_eq!(up_next(&server).await, vec![episodes[1].to_string()]);
}

#[tokio::test]
async fn an_episode_of_any_age_is_fetched_and_shows_only_once_it_is_here() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for (aired, watched, want_status) in [
        (20, 1, "none"),
        (8, 9, "none"),
        (4000, 1, "none"),
        (30, 1, "watching"),
    ] {
        let label = format!("aired {aired}, watched {watched} days ago, want {want_status}");
        sqlx::query(
            "TRUNCATE tv_shows, job_status, debrid_stream_sessions, debrid_cache_files CASCADE",
        )
        .execute(&server.pool)
        .await
        .unwrap();
        let episodes = season_of(&server, 2).await;
        aired_days_ago(&server, episodes[0], aired + 7).await;
        aired_days_ago(&server, episodes[1], aired).await;
        sqlx::query("UPDATE tv_episodes SET want_status = $2 WHERE id = $1")
            .bind(episodes[1])
            .bind(want_status)
            .execute(&server.pool)
            .await
            .unwrap();
        watched_days_ago(&server, episodes[0], watched).await;

        assert!(up_next(&server).await.is_empty(), "{label}: no copy");
        watch(&server).await;
        let queued = queued(&server).await;
        assert_eq!(queued.len(), 1, "{label}");
        assert_eq!(queued[0]["episode_id"], json!(episodes[1]), "{label}");

        cached_release(&server, episodes[1], "whole", true).await;
        let expected = vec![episodes[1].to_string()];
        assert_eq!(up_next(&server).await, expected, "{label}: copy");
    }
}

#[tokio::test]
async fn an_episode_opened_for_under_a_minute_is_still_fetched_and_kept() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for (position, awaited) in [(5, true), (59, true), (60, false)] {
        sqlx::query(
            "TRUNCATE tv_shows, job_status, debrid_stream_sessions, debrid_cache_files CASCADE",
        )
        .execute(&server.pool)
        .await
        .unwrap();
        let episodes = caught_up(&server).await;
        exec(
            &server,
            "INSERT INTO tv_watch_states (id, episode_id, user_id, watched, position_seconds)
             SELECT gen_random_uuid(), $1, id, FALSE, $2 FROM users WHERE role = 'admin' LIMIT 1",
            episodes[1],
            position,
        )
        .await;
        sqlx::query("TRUNCATE job_status")
            .execute(&server.pool)
            .await
            .unwrap();

        watch(&server).await;
        assert_eq!(
            queued(&server).await.len(),
            usize::from(awaited),
            "{position}s: fetch"
        );

        cached_release(&server, episodes[1], "copy", true).await;
        watch(&server).await;
        let held: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM debrid_cache_files WHERE expires_at > NOW() + INTERVAL '13 days'",
        )
        .fetch_one(&server.pool)
        .await
        .unwrap();
        assert_eq!(held, i64::from(awaited), "{position}s: keep");
    }
}

#[tokio::test]
async fn a_copy_of_a_later_episode_is_not_offered_ahead_of_the_next_one() {
    let server = TestServer::start_api_only().await;
    let episodes = season_of(&server, 3).await;
    for (episode, aired) in episodes.iter().zip([30, 23, 16]) {
        aired_days_ago(&server, *episode, aired).await;
    }
    watched_days_ago(&server, episodes[0], 1).await;
    cached_release(&server, episodes[2], "ahead", true).await;
    assert!(up_next(&server).await.is_empty());

    cached_release(&server, episodes[1], "next", true).await;
    assert_eq!(up_next(&server).await, vec![episodes[1].to_string()]);
}

#[tokio::test]
async fn marking_episodes_watched_fetches_the_next_one_at_once() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for (label, path, next) in [
        ("episode", "episodes/{e0}/watch-state", 1),
        ("earlier", "episodes/{e2}/watch-state/earlier", 2),
        ("season", "seasons/{s1}/watch-state", 3),
    ] {
        sqlx::query("TRUNCATE tv_shows, job_status CASCADE")
            .execute(&server.pool)
            .await
            .unwrap();
        let mut episodes = season_of(&server, 3).await;
        let (season, show): (Uuid, Uuid) = sqlx::query_as("SELECT id, show_id FROM tv_seasons")
            .fetch_one(&server.pool)
            .await
            .unwrap();
        let later = crate::dashboard_test::create_season(&server.pool, show, 2).await;
        episodes.push(crate::dashboard_test::create_episode(&server.pool, later, 1).await);
        for (episode, aired) in episodes.iter().zip([30, 23, 16, 9]) {
            aired_days_ago(&server, *episode, aired).await;
        }
        let path = path
            .replace("{e0}", &episodes[0].to_string())
            .replace("{e2}", &episodes[2].to_string())
            .replace("{s1}", &season.to_string());
        server
            .admin_client()
            .put_json(
                &format!("/api/v1/admin/tv/{path}"),
                &json!({ "watched": true }),
            )
            .await
            .assert_ok();
        let queued = queued(&server).await;
        assert_eq!(queued.len(), 1, "{label}");
        assert_eq!(queued[0]["episode_id"], json!(episodes[next]), "{label}");
    }
}

#[tokio::test]
async fn the_copy_a_viewer_is_up_to_does_not_expire() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    let episodes = season_of(&server, 3).await;
    for (episode, aired) in episodes.iter().zip([30, 23, 16]) {
        aired_days_ago(&server, *episode, aired).await;
    }
    watched_days_ago(&server, episodes[0], 1).await;
    cached_release(&server, episodes[1], "next", true).await;
    cached_release(&server, episodes[2], "after", true).await;
    watch(&server).await;
    let held: Vec<String> = sqlx::query_scalar(
        "SELECT release_key FROM debrid_cache_files WHERE expires_at > NOW() + INTERVAL '13 days'",
    )
    .fetch_all(&server.pool)
    .await
    .unwrap();
    assert_eq!(held, ["next"]);
}

#[tokio::test]
async fn the_watch_downloads_the_new_episode_which_then_shows() {
    let rig = Rig::start(
        crate::common::debrid_upstream::UpstreamPlan::new(noise(MB)),
        "ep.mkv",
    )
    .await;
    rig.mount_search(json!([rig.option("newhash")])).await;
    let server = &rig.server;
    let episodes = caught_up(server).await;

    watch(server).await;
    let queued_now = queued(server).await;
    assert_eq!(queued_now.len(), 1, "{queued_now:?}");
    assert_eq!(queued_now[0]["episode_id"], json!(episodes[1]));

    server
        .process_pending_jobs(&DebridDownloadAheadHandler::new(server.app_state.clone()))
        .await;
    assert_eq!(up_next(server).await, vec![episodes[1].to_string()]);

    let held: bool = sqlx::query_scalar(
        "SELECT expires_at > NOW() + INTERVAL '13 days' FROM debrid_cache_files WHERE release_key = 'newhash'",
    )
    .fetch_one(&server.pool)
    .await
    .unwrap();
    assert!(held, "the new episode may be evicted before it is watched");

    watch(server).await;
    assert_eq!(
        queued(server).await.len(),
        1,
        "queued a cached episode again"
    );
}

#[tokio::test]
async fn the_watch_retries_only_after_a_pause() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    caught_up(&server).await;

    watch(&server).await;
    watch(&server).await;
    assert_eq!(queued(&server).await.len(), 1);

    sqlx::query(
        r#"UPDATE job_status
           SET status = 'completed', result = '{"skipped": "nothing streamable"}',
               created_at = NOW() - INTERVAL '3 hours', completed_at = NOW() - INTERVAL '3 hours'
           WHERE job_type = $1"#,
    )
    .bind(AHEAD_JOB)
    .execute(&server.pool)
    .await
    .unwrap();
    watch(&server).await;
    assert_eq!(queued(&server).await.len(), 2);
}

#[derive(Debug, Clone, Copy)]
enum Skip {
    Unaired,
    WantedOnReleaseDay,
    AlreadyCached,
    ShowDismissed,
    ShowAbandoned,
}

async fn arrange(server: &TestServer, skip: Skip, e: &[Uuid]) {
    let watched_ago = "UPDATE tv_watch_states SET watched_at = NOW() - make_interval(days => $2),
                                                  updated_at = NOW() - make_interval(days => $2)
                       WHERE episode_id = $1";
    match skip {
        Skip::Unaired => aired_days_ago(server, e[1], -5).await,
        Skip::WantedOnReleaseDay => {
            aired_days_ago(server, e[1], 0).await;
            exec(
                server,
                "UPDATE tv_episodes SET want_status = 'wanted' WHERE id = $1 AND $2 = $2",
                e[1],
                0,
            )
            .await
        }
        Skip::AlreadyCached => cached_release(server, e[1], "have", true).await,
        Skip::ShowDismissed => {
            exec(
                server,
                "INSERT INTO up_next_dismissals (user_id, kind, target)
                 SELECT u.id, 'show', se.show_id::text
                 FROM users u, tv_episodes te JOIN tv_seasons se ON se.id = te.season_id
                 WHERE u.role = 'admin' AND te.id = $1 AND $2 = $2",
                e[1],
                0,
            )
            .await
        }
        Skip::ShowAbandoned => exec(server, watched_ago, e[0], 20).await,
    }
}

#[tokio::test]
async fn the_watch_leaves_episodes_it_should_not_fetch() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    for skip in [
        Skip::Unaired,
        Skip::WantedOnReleaseDay,
        Skip::AlreadyCached,
        Skip::ShowDismissed,
        Skip::ShowAbandoned,
    ] {
        sqlx::query("TRUNCATE tv_shows, job_status, up_next_dismissals CASCADE")
            .execute(&server.pool)
            .await
            .unwrap();
        let episodes = caught_up(&server).await;
        sqlx::query("TRUNCATE job_status")
            .execute(&server.pool)
            .await
            .unwrap();
        arrange(&server, skip, &episodes).await;
        watch(&server).await;
        assert!(queued(&server).await.is_empty(), "{skip:?}");
    }
}

/// Kobload gets the release day; after that a stream is fetched for it as for any other.
#[tokio::test]
async fn a_wanted_episode_that_never_arrived_is_offered_once_a_copy_is_here() {
    let server = TestServer::start_api_only().await;
    with_kobload(&server).await;
    let want = "UPDATE tv_episodes SET want_status = 'watching' WHERE id = $1 AND $2 = $2";

    let episodes = caught_up(&server).await;
    exec(&server, want, episodes[1], 0).await;
    watch(&server).await;
    assert_eq!(queued(&server).await[0]["episode_id"], json!(episodes[1]));
    assert!(up_next(&server).await.is_empty(), "nothing to play yet");
    assert!(continue_episode(&server, episodes[1]).await.is_null());
    cached_release(&server, episodes[1], "whole", true).await;
    assert_eq!(up_next(&server).await, vec![episodes[1].to_string()]);
    assert_eq!(
        continue_episode(&server, episodes[1]).await,
        json!(episodes[1].to_string())
    );
    assert!(copy_on_disk(&server, episodes[1]).await);
}

async fn copy_on_disk(server: &TestServer, episode: Uuid) -> bool {
    let show: Uuid = sqlx::query_scalar(
        "SELECT s.show_id FROM tv_seasons s JOIN tv_episodes e ON e.season_id = s.id
         WHERE e.id = $1",
    )
    .bind(episode)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/tv/shows/{show}"))
        .await;
    resp.assert_ok();
    resp.json::<Value>()["seasons"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|season| season["episodes"].as_array().unwrap())
        .find(|ep| ep["id"] == json!(episode.to_string()))
        .unwrap()["copy_on_disk"]
        == json!(true)
}

async fn continue_episode(server: &TestServer, episode: Uuid) -> Value {
    let show: Uuid = sqlx::query_scalar(
        "SELECT s.show_id FROM tv_seasons s JOIN tv_episodes e ON e.season_id = s.id
         WHERE e.id = $1",
    )
    .bind(episode)
    .fetch_one(&server.pool)
    .await
    .unwrap();
    let resp = server
        .admin_client()
        .get(&format!("/api/v1/admin/tv/shows/{show}"))
        .await;
    resp.assert_ok();
    resp.json::<Value>()["continue_episode"]["episode_id"].clone()
}

/// A show listed for Monday that lands on Friday: the whole file on disk is what counts,
/// on Home and on the show page alike.
#[tokio::test]
async fn a_future_listed_episode_shows_once_a_whole_copy_is_on_disk() {
    let server = TestServer::start_api_only().await;
    for (label, copy, want_status, shows) in [
        ("no copy", None, "none", false),
        ("partial copy", Some(false), "none", false),
        ("whole copy", Some(true), "none", true),
        ("whole copy of a wanted episode", Some(true), "wanted", true),
        ("no copy of a wanted episode", None, "wanted", false),
    ] {
        sqlx::query("TRUNCATE tv_shows, debrid_stream_sessions, debrid_cache_files CASCADE")
            .execute(&server.pool)
            .await
            .unwrap();
        let episodes = caught_up(&server).await;
        aired_days_ago(&server, episodes[1], -3).await;
        sqlx::query("UPDATE tv_episodes SET want_status = $2 WHERE id = $1")
            .bind(episodes[1])
            .bind(want_status)
            .execute(&server.pool)
            .await
            .unwrap();
        if let Some(complete) = copy {
            cached_release(&server, episodes[1], "early", complete).await;
        }

        let expected = episodes[1].to_string();
        assert_eq!(up_next(&server).await.contains(&expected), shows, "{label}");
        assert_eq!(
            continue_episode(&server, episodes[1]).await == json!(expected),
            shows,
            "{label}: show page"
        );
        assert_eq!(
            copy_on_disk(&server, episodes[1]).await,
            shows,
            "{label}: the app picks the next episode from this flag"
        );
    }
}

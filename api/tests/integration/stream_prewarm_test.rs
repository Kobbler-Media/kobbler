use crate::common::debrid_rig::*;
use crate::common::debrid_upstream::{UpstreamPlan, WholeBody};
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::time::Duration;
use uuid::Uuid;
use wiremock::matchers::{body_partial_json, method, path_regex};
use wiremock::{Mock, ResponseTemplate};

const PREWARM: &str = "/api/v1/admin/stream/prewarm";
const WARM_HEAD: usize = 8 * MB;

/// A real video followed by enough padding that the warm head is only part of it.
fn padded_fixture() -> Vec<u8> {
    let mut data = ITA_ENG_FIXTURE.to_vec();
    data.extend(noise(12 * MB));
    data
}

async fn warm_rig(data: Vec<u8>, release_key: &str) -> Rig {
    let rig = Rig::start(UpstreamPlan::new(data), "film.mkv").await;
    rig.mount_search(json!([rig.option(release_key)])).await;
    rig
}

fn movie_body(movie: Uuid) -> Value {
    json!({ "media_type": "movie", "media_id": movie, "capabilities": direct_play_caps() })
}

async fn prewarm(rig: &Rig, body: &Value) -> TestResponse {
    rig.server.admin_client().post_json(PREWARM, body).await
}

async fn prewarm_ok(rig: &Rig, body: &Value) -> Value {
    let resp = prewarm(rig, body).await;
    resp.assert_ok();
    resp.json()
}

fn prewarm_id(reply: &Value) -> Uuid {
    reply["prewarm_id"].as_str().unwrap().parse().unwrap()
}

async fn claim(rig: &Rig, id: Uuid) -> TestResponse {
    rig.server
        .admin_client()
        .post_json(&format!("{PREWARM}/{id}/claim"), &json!({}))
        .await
}

async fn wait_ready(rig: &Rig, body: &Value) -> Value {
    let deadline = std::time::Instant::now() + Duration::from_secs(15);
    loop {
        let reply = prewarm_ok(rig, body).await;
        if reply["state"] == "ready" {
            return reply;
        }
        assert!(std::time::Instant::now() < deadline, "never ready: {reply}");
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

fn session_of(rig: &Rig, id: Uuid) -> Option<Uuid> {
    rig.server
        .app_state
        .stream_prewarms
        .entries_snapshot()
        .into_iter()
        .find(|(pid, _)| *pid == id)
        .map(|(_, sid)| sid)
}

#[tokio::test]
async fn repeat_prewarms_of_a_title_are_one_warm_resolve() {
    let rig = warm_rig(padded_fixture(), "warmhash").await;
    rig.set_config(json!({ "preferred_audio_language": "english" }))
        .await;
    let body = movie_body(rig.movie().await);

    let first = prewarm_ok(&rig, &body).await;
    let second = prewarm_ok(&rig, &body).await;

    assert_eq!(prewarm_id(&first), prewarm_id(&second));
    assert_eq!(first["option"]["id"], "opt-warmhash", "{first}");
    assert!(
        matches!(first["state"].as_str(), Some("warming" | "ready")),
        "{first}"
    );
    let resolves = rig.kobload_requests("/stream/resolve").await;
    assert_eq!(resolves.len(), 1, "a repeat prewarm resolved again");
    assert_eq!(resolves[0]["priority"], "warm");
    let searches = rig.kobload_requests("/stream/search").await;
    assert_eq!(searches[0]["audio_languages"], json!(["english"]));
}

#[tokio::test]
async fn a_claimed_prewarm_plays_its_first_bytes_from_disk_at_once() {
    let data = padded_fixture();
    let rig = warm_rig(data.clone(), "claimhash").await;
    let movie = rig.movie().await;
    let body = movie_body(movie);

    let id = prewarm_id(&wait_ready(&rig, &body).await);
    tokio::time::sleep(Duration::from_millis(300)).await;
    let warmed = std::fs::metadata(rig.cache_file("claimhash"))
        .unwrap()
        .len() as usize;
    assert!(
        warmed >= WARM_HEAD.min(data.len()) && warmed < data.len(),
        "a warm session downloads its head and stops: {warmed} of {}",
        data.len()
    );

    let resp = claim(&rig, id).await;
    resp.assert_ok();
    let session: Value = resp.json();
    let session_id = session_id_of(&session);
    assert!(session["direct_url"].is_string(), "{session}");
    assert_eq!(session["media_id"], json!(movie), "{session}");
    assert_eq!(session["preferred_audio_stream_index"], 2, "{session}");

    let head = play(&rig.server, session_id, "bytes=0-65535").await;
    assert_eq!(head.status, StatusCode::PARTIAL_CONTENT);
    assert!(head.body == data[..65536]);
    assert!(
        !rig.upstream
            .ranges_seen()
            .iter()
            .any(|r| r == "bytes=0-65535"),
        "the warmed head was proxied"
    );
    rig.wait_for_local("claimhash", data.len() as u64).await;

    let again = claim(&rig, id).await;
    again.assert_ok();
    assert_eq!(
        session_id_of(&again.json()),
        session_id,
        "claims are idempotent"
    );
}

#[tokio::test]
async fn resolving_the_warmed_release_claims_it() {
    let rig = warm_rig(padded_fixture(), "walkhash").await;
    let movie = rig.movie().await;
    let id = prewarm_id(&prewarm_ok(&rig, &movie_body(movie)).await);
    let session = session_of(&rig, id).unwrap();

    let resolved = rig
        .resolve_with(&rig.resolve_body("walkhash", movie, direct_play_caps()))
        .await;

    assert_eq!(session_id_of(&resolved), session);
    wait_until_async(
        Duration::from_secs(5),
        "the claim never resolved for the viewer",
        || async { rig.kobload_requests("/stream/resolve").await.len() >= 2 },
    )
    .await;
    let asked: Vec<Value> = rig
        .kobload_requests("/stream/resolve")
        .await
        .into_iter()
        .map(|r| r["priority"].clone())
        .collect();
    assert_eq!(
        asked,
        [json!("warm"), json!("user")],
        "the resolve walked the options instead of claiming"
    );
}

#[tokio::test]
async fn an_untouched_prewarm_expires_and_its_claim_is_gone() {
    let rig = warm_rig(ITA_ENG_FIXTURE.to_vec(), "expirehash").await;
    let state = &rig.server.app_state;
    for sweep in [false, true] {
        let body = movie_body(rig.movie().await);
        let id = prewarm_id(&wait_ready(&rig, &body).await);
        let session = session_of(&rig, id).unwrap();

        state
            .stream_prewarms
            .backdate(id, Duration::from_secs(4 * 60));
        rig.server
            .admin_client()
            .post_json(&format!("{PREWARM}/{id}/touch"), &json!({}))
            .await
            .assert_status(StatusCode::NO_CONTENT);
        state
            .stream_prewarms
            .backdate(id, Duration::from_secs(2 * 60));
        assert!(
            state.playback_sessions.contains_key(&session),
            "a touch keeps it warm"
        );

        state
            .stream_prewarms
            .backdate(id, Duration::from_secs(6 * 60));
        if sweep {
            kobbler_app::playback::stream_prewarm::sweep(state).await;
            assert!(!state.playback_sessions.contains_key(&session));
        }
        claim(&rig, id).await.assert_status(StatusCode::GONE);
        assert!(!state.playback_sessions.contains_key(&session));
        assert!(
            rig.cache_file("expirehash").exists(),
            "expiry keeps the cache"
        );
    }
}

#[tokio::test]
async fn a_released_prewarm_cannot_be_claimed() {
    let rig = warm_rig(ITA_ENG_FIXTURE.to_vec(), "releasehash").await;
    let id = prewarm_id(&prewarm_ok(&rig, &movie_body(rig.movie().await)).await);
    let session = session_of(&rig, id).unwrap();

    rig.server
        .admin_client()
        .delete(&format!("{PREWARM}/{id}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);

    assert!(
        !rig.server
            .app_state
            .playback_sessions
            .contains_key(&session)
    );
    claim(&rig, id).await.assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_prewarm_whose_stream_failed_is_a_conflict() {
    let mut plan = UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec());
    plan.refuse = Some(StatusCode::FORBIDDEN);
    let rig = Rig::start(plan, "film.mkv").await;
    rig.mount_search(json!([rig.option("failhash")])).await;
    let id = prewarm_id(&prewarm_ok(&rig, &movie_body(rig.movie().await)).await);
    let session = session_of(&rig, id).unwrap();
    let state = &rig.server.app_state;
    wait_until(Duration::from_secs(10), "the probe never failed", || {
        state
            .playback_sessions
            .get(&session)
            .is_some_and(|s| s.error.is_some())
    })
    .await;

    claim(&rig, id).await.assert_status(StatusCode::CONFLICT);
}

#[tokio::test]
async fn nothing_streamable_is_no_content() {
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    let mut uncached = rig.option("coldhash");
    uncached["cached"] = json!(false);
    uncached["availability"] = json!("uncached");
    rig.mount_search(json!([uncached])).await;

    prewarm(&rig, &movie_body(rig.movie().await))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    assert!(rig.kobload_requests("/stream/resolve").await.is_empty());
}

#[tokio::test]
async fn a_viewer_holds_at_most_two_prewarms() {
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    let mut ids = Vec::new();
    for hash in ["cap1hash", "cap2hash", "cap3hash"] {
        rig.kobload.reset().await;
        rig.mount_resolve().await;
        rig.mount_search(json!([rig.option(hash)])).await;
        ids.push(prewarm_id(
            &prewarm_ok(&rig, &movie_body(rig.movie().await)).await,
        ));
    }

    claim(&rig, ids[0])
        .await
        .assert_status(StatusCode::NOT_FOUND);
    claim(&rig, ids[2]).await.assert_ok();
}

/// kobapp sends a Discover episode's numbers at the top level and inside `auto_create`.
#[tokio::test]
async fn a_discover_episode_prewarm_takes_its_numbers_from_either_place() {
    let rig = warm_rig(ITA_ENG_FIXTURE.to_vec(), "episodehash").await;
    let cases = [
        (
            "both agree",
            json!(1),
            json!(2),
            json!(1),
            json!(2),
            "1",
            "2",
        ),
        (
            "top level only",
            json!(3),
            json!(4),
            Value::Null,
            Value::Null,
            "3",
            "4",
        ),
        (
            "auto_create only",
            Value::Null,
            Value::Null,
            json!(5),
            json!(6),
            "5",
            "6",
        ),
        (
            "top level wins",
            json!(7),
            json!(8),
            json!(9),
            json!(9),
            "7",
            "8",
        ),
    ];
    for (i, (name, season, episode, ac_season, ac_episode, want_s, want_e)) in
        cases.into_iter().enumerate()
    {
        let body = json!({
            "media_type": "tv",
            "season": season,
            "episode": episode,
            "capabilities": direct_play_caps(),
            "auto_create": {
                "title": "Warm Show",
                "identifiers": { "tmdb_id": format!("70{i}") },
                "provider": "tmdb",
                "provider_id": format!("70{i}"),
                "season_number": ac_season,
                "episode_number": ac_episode
            }
        });
        let reply = prewarm(&rig, &body).await;
        assert!(reply.status.is_success(), "{name}: {}", reply.status);
        let search = rig.kobload_requests("/stream/search").await.pop().unwrap();
        let want = &search["media_want"];
        assert_eq!(want["season"], want_s, "{name}: {search}");
        assert_eq!(want["episode"], want_e, "{name}: {search}");
        if let Ok(reply) = serde_json::from_slice::<Value>(reply.bytes()) {
            rig.server
                .admin_client()
                .delete(&format!("{PREWARM}/{}", prewarm_id(&reply)))
                .await;
        }
    }
}

#[tokio::test]
async fn a_release_on_disk_is_warmed_without_a_search() {
    let rig = warm_rig(padded_fixture(), "searchhash").await;
    let movie = rig.movie().await;
    let first = session_id_of(
        &rig.resolve_with(&rig.resolve_body("diskhash", movie, direct_play_caps()))
            .await,
    );
    rig.wait_for_complete("diskhash").await;
    rig.server
        .admin_client()
        .delete(&format!("/api/v1/admin/playback/sessions/{first}"))
        .await;
    let searches = rig.kobload_requests("/stream/search").await.len();

    let reply = wait_ready(&rig, &movie_body(movie)).await;
    let claimed: Value = claim(&rig, prewarm_id(&reply)).await.json();
    let release_key: Option<String> =
        sqlx::query_scalar("SELECT release_key FROM debrid_stream_sessions WHERE id = $1")
            .bind(session_id_of(&claimed))
            .fetch_one(&rig.server.pool)
            .await
            .unwrap();
    assert_eq!(release_key.as_deref(), Some("diskhash"));
    assert_eq!(
        rig.kobload_requests("/stream/search").await.len(),
        searches,
        "searched with the release on disk"
    );
}

/// A warm resolve's URLs serve below library downloads; the viewer who claims the session
/// downloads the rest through URLs resolved for them.
#[tokio::test]
async fn a_claimed_prewarm_downloads_the_rest_through_a_viewer_resolved_url() {
    let data = padded_fixture();
    let mut plan = UpstreamPlan::new(data.clone());
    plan.whole = WholeBody::Pause {
        first: WARM_HEAD + MB,
        pause: Duration::from_secs(120),
    };
    let rig = Rig::start(plan, "film.mkv").await;
    rig.mount_search(json!([rig.option("purposehash")])).await;
    for priority in ["warm", "user"] {
        Mock::given(method("POST"))
            .and(path_regex("/api/v1/stream/resolve$"))
            .and(body_partial_json(json!({ "priority": priority })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "stream_url": rig.upstream.url(&format!("{priority}/play/film.mkv")),
                "cache_url": rig.upstream.url(&format!("{priority}/cache/film.mkv")),
                "filename": "film.mkv",
                "filesize": data.len(),
                "cached": true,
            })))
            .with_priority(1)
            .mount(&rig.kobload)
            .await;
    }
    let body = movie_body(rig.movie().await);
    let id = prewarm_id(&wait_ready(&rig, &body).await);

    // The warm session's own readers stay on its warm URL; only the download has no agent.
    let before_claim = rig.upstream.requests().len();
    claim(&rig, id).await.assert_ok();
    rig.wait_for_local("purposehash", data.len() as u64).await;

    let rest: Vec<String> = rig
        .upstream
        .requests()
        .into_iter()
        .skip(before_claim)
        .filter(|r| r.range.as_ref().is_some_and(|range| range.ends_with('-')))
        .filter(|r| r.agent.is_none())
        .filter(|r| r.path.ends_with("/cache/film.mkv"))
        .map(|r| r.path)
        .collect();
    assert!(!rest.is_empty(), "the rest was never fetched by range");
    assert!(
        rest.iter().all(|p| p == "/user/cache/film.mkv"),
        "the claimed download went through {rest:?}"
    );
    let asked: Vec<Value> = rig
        .kobload_requests("/stream/resolve")
        .await
        .into_iter()
        .map(|r| r["priority"].clone())
        .collect();
    assert_eq!(asked, [json!("warm"), json!("user")]);
}

/// A speculative warm must not spend the stream-first reserve; a viewer's probe is what it
/// is for.
#[tokio::test]
async fn a_warm_probe_reads_its_cache_url_and_a_viewers_reads_play() {
    for (priority, read, unread) in [("warm", "cache", "play"), ("user", "play", "cache")] {
        let data = padded_fixture();
        let mut plan = UpstreamPlan::new(data.clone());
        plan.whole = WholeBody::Stall { first: 0 };
        let rig = Rig::start(plan, "film.mkv").await;
        rig.mount_search(json!([rig.option("probehash")])).await;
        Mock::given(method("POST"))
            .and(path_regex("/api/v1/stream/resolve$"))
            .and(body_partial_json(json!({ "priority": priority })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "stream_url": rig.upstream.url("lane/play/film.mkv"),
                "cache_url": rig.upstream.url("lane/cache/film.mkv"),
                "filename": "film.mkv",
                "filesize": data.len(),
                "cached": true,
            })))
            .with_priority(1)
            .mount(&rig.kobload)
            .await;
        let movie = rig.movie().await;
        if priority == "warm" {
            prewarm_ok(&rig, &movie_body(movie)).await;
        } else {
            rig.resolve_with(&rig.resolve_body("probehash", movie, direct_play_caps()))
                .await;
        }

        let ranged = |lane: &str| {
            let path = format!("/lane/{lane}/film.mkv");
            rig.upstream
                .requests()
                .into_iter()
                .filter(|r| r.range.is_some() && r.path == path)
                .count()
        };
        wait_until(Duration::from_secs(10), "the probe read nothing", || {
            ranged(read) > 0
        })
        .await;
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(ranged(unread), 0, "{priority} probe read {unread}");
    }
}

/// kobload failing at the claim leaves the download on its warm URL only until a retry works.
#[tokio::test]
async fn a_claim_whose_viewer_resolve_fails_retries_the_upgrade() {
    let data = padded_fixture();
    let mut plan = UpstreamPlan::new(data.clone());
    plan.whole = WholeBody::Pause {
        first: WARM_HEAD + MB,
        pause: Duration::from_secs(120),
    };
    plan.range_delay = Duration::from_secs(3);
    let rig = Rig::start(plan, "film.mkv").await;
    rig.mount_search(json!([rig.option("retryhash")])).await;
    let urls = |lane: &str| {
        json!({
            "stream_url": rig.upstream.url(&format!("{lane}/play/film.mkv")),
            "cache_url": rig.upstream.url(&format!("{lane}/cache/film.mkv")),
            "filename": "film.mkv",
            "filesize": data.len(),
            "cached": true,
        })
    };
    let resolve = |priority: &str| {
        Mock::given(method("POST"))
            .and(path_regex("/api/v1/stream/resolve$"))
            .and(body_partial_json(json!({ "priority": priority })))
    };
    resolve("warm")
        .respond_with(ResponseTemplate::new(200).set_body_json(urls("warm")))
        .with_priority(1)
        .mount(&rig.kobload)
        .await;
    resolve("user")
        .respond_with(ResponseTemplate::new(503).set_body_string("kobload is busy"))
        .up_to_n_times(1)
        .with_priority(1)
        .mount(&rig.kobload)
        .await;
    resolve("user")
        .respond_with(ResponseTemplate::new(200).set_body_json(urls("user")))
        .with_priority(2)
        .mount(&rig.kobload)
        .await;
    let body = movie_body(rig.movie().await);
    let id = prewarm_id(&wait_ready(&rig, &body).await);

    claim(&rig, id).await.assert_ok();

    wait_until(
        Duration::from_secs(8),
        "the claimed download stayed on its warm URL",
        || {
            rig.upstream
                .requests()
                .iter()
                .any(|r| r.path == "/user/cache/film.mkv" && r.range.is_some())
        },
    )
    .await;
    rig.wait_for_local("retryhash", data.len() as u64).await;
    assert!(std::fs::read(rig.cache_file("retryhash")).unwrap() == data);
}

/// Warms `data`, claims it once the warm session has had time to read the file, and waits
/// for `stored` to say the claimed session's row holds what was read.
async fn assert_stored_on_claim(data: Vec<u8>, on_disk: bool, stored: &'static str) {
    let rig = warm_rig(data, "readhash").await;
    let movie = rig.movie().await;
    if on_disk {
        rig.put_on_disk("readhash", movie).await;
    }
    let body = movie_body(movie);
    let id = prewarm_id(&wait_ready(&rig, &body).await);
    tokio::time::sleep(Duration::from_secs(4)).await;

    let session = session_id_of(&claim(&rig, id).await.json());

    wait_until_async(
        Duration::from_millis(1500),
        &format!("never stored, on disk: {on_disk}: {stored}"),
        || async {
            sqlx::query_scalar::<_, bool>(stored)
                .bind(session)
                .fetch_one(&rig.server.pool)
                .await
                .unwrap()
        },
    )
    .await;
}

#[tokio::test]
async fn what_a_warm_session_read_of_its_subtitles_is_stored_when_it_is_claimed() {
    const SUBTITLES_STORED: &str =
        "SELECT subtitle_tracks IS NOT NULL FROM debrid_stream_sessions WHERE id = $1";
    let subtitled = crate::subtitle_insight_test::source_mkv();
    tokio::join!(
        assert_stored_on_claim(subtitled.to_vec(), false, SUBTITLES_STORED),
        assert_stored_on_claim(subtitled.to_vec(), true, SUBTITLES_STORED),
    );
}

#[tokio::test]
async fn the_picture_a_warm_session_measured_is_stored_when_it_is_claimed() {
    assert_stored_on_claim(
        LETTERBOXED_FIXTURE.to_vec(),
        false,
        "SELECT picture IS NOT NULL FROM debrid_stream_sessions WHERE id = $1",
    )
    .await;
}

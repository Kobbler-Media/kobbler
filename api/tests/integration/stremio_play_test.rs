//! Stremio as a kobbler client: the streams it lists, the play URLs it replays on every reopen
//! of a stream, and the files its plays leave for kobbler's own players.

use crate::common::debrid_rig::*;
use crate::common::debrid_upstream::UpstreamPlan;
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{body_partial_json, method, path, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

const IMDB: &str = "tt7100001";
const STREMIO_KEY: &str = "stremio-key";

async fn stremio_rig(options: Value) -> Rig {
    let rig = Rig::start(UpstreamPlan::new(ITA_ENG_FIXTURE.to_vec()), "film.mkv").await;
    sqlx::query(
        "INSERT INTO stremio_api_keys (user_id, api_key)
         SELECT id, $1 FROM users WHERE role = 'admin' LIMIT 1",
    )
    .bind(STREMIO_KEY)
    .execute(&rig.server.pool)
    .await
    .unwrap();
    rig.mount_search(options).await;
    rig
}

async fn library_movie(rig: &Rig) -> Uuid {
    let movie = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, year, identifiers, enriched_at)
         VALUES ($1, 'Stremio Movie', 2025, jsonb_build_object('imdb_id', $2::TEXT), NOW())",
    )
    .bind(movie)
    .bind(IMDB)
    .execute(&rig.server.pool)
    .await
    .unwrap();
    movie
}

async fn fail_resolves_of(rig: &Rig, release_key: &str) {
    Mock::given(method("POST"))
        .and(path_regex("/api/v1/stream/resolve$"))
        .and(body_partial_json(json!({ "release_key": release_key })))
        .respond_with(ResponseTemplate::new(500).set_body_string("not cached"))
        .with_priority(1)
        .mount(&rig.kobload)
        .await;
}

async fn streams(rig: &Rig, imdb: &str) -> Vec<Value> {
    let resp = TestClient::new(&rig.server.api_url)
        .get(&format!("/stremio/{STREMIO_KEY}/stream/movie/{imdb}.json"))
        .await;
    resp.assert_ok();
    let body: Value = resp.json();
    body["streams"].as_array().cloned().unwrap_or_default()
}

/// The play URL Stremio lists first.
async fn listed(rig: &Rig, imdb: &str) -> String {
    let streams = streams(rig, imdb).await;
    let url = streams
        .first()
        .and_then(|s| s["url"].as_str())
        .unwrap_or_else(|| panic!("nothing listed"));
    url[url.find("/stremio/").unwrap()..].to_string()
}

async fn follow(rig: &Rig, play_path: &str) -> Uuid {
    let resp = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap()
        .get(format!("{}{play_path}", rig.server.api_url))
        .send()
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::TEMPORARY_REDIRECT, "{play_path}");
    let location = resp.headers()[reqwest::header::LOCATION].to_str().unwrap();
    location.rsplit('/').next().unwrap().parse().unwrap()
}

struct Asks {
    searches: usize,
    resolves: usize,
}

async fn asks(rig: &Rig) -> Asks {
    Asks {
        searches: rig.kobload_requests("/stream/search").await.len(),
        resolves: rig.kobload_requests("/stream/resolve").await.len(),
    }
}

async fn assert_asked_nothing_since(rig: &Rig, before: &Asks, what: &str) {
    let now = asks(rig).await;
    assert_eq!(now.resolves, before.resolves, "{what} resolved again");
    assert_eq!(now.searches, before.searches, "{what} searched again");
}

/// What an API restart forgets: every session in memory and Stremio's play cache.
async fn restart(rig: &Rig, session: Uuid) {
    end_playback(&rig.server, session).await;
    let state = &rig.server.app_state;
    state.stremio_play_cache.clear();
    state.stremio_resolve_locks.clear();
    state.stremio_watches.clear();
}

#[tokio::test]
async fn a_reopen_of_a_failed_over_stream_asks_kobload_nothing() {
    let rig = stremio_rig(json!([rig_option("deadhash"), rig_option("livehash")])).await;
    library_movie(&rig).await;
    fail_resolves_of(&rig, "deadhash").await;
    let play = listed(&rig, IMDB).await;
    assert!(play.contains("opt-deadhash"), "{play}");
    let session = follow(&rig, &play).await;

    // Stremio lists the streams again when the player comes back to the title.
    streams(&rig, IMDB).await;
    let before = asks(&rig).await;
    for reopen in 0..2 {
        assert_eq!(follow(&rig, &play).await, session, "reopen {reopen}");
    }
    assert_asked_nothing_since(&rig, &before, "a reopen").await;
}

#[tokio::test]
async fn a_reopen_after_a_restart_plays_the_file_on_disk_without_kobload() {
    let rig = stremio_rig(json!([rig_option("deadhash"), rig_option("livehash")])).await;
    library_movie(&rig).await;
    fail_resolves_of(&rig, "deadhash").await;
    let play = listed(&rig, IMDB).await;
    let session = follow(&rig, &play).await;
    rig.wait_for_complete("livehash").await;

    restart(&rig, session).await;
    let before = asks(&rig).await;
    let reopened = follow(&rig, &play).await;

    assert_asked_nothing_since(&rig, &before, "a reopen after a restart").await;
    let played = play_stremio(&rig, reopened, "bytes=0-").await;
    assert!(played == ITA_ENG_FIXTURE, "the reopen played another file");
}

#[tokio::test]
async fn a_stremio_download_is_the_titles_release_on_disk_for_kobbler() {
    let tmdb_imdb = "tt0084787";
    for (case, imdb) in [
        ("library movie", IMDB),
        ("movie only TMDB knows", tmdb_imdb),
    ] {
        let rig = stremio_rig(json!([rig_option("livehash")])).await;
        library_movie(&rig).await;
        let _tmdb = tmdb(&rig).await;
        let session = follow(&rig, &listed(&rig, imdb).await).await;
        rig.wait_for_complete("livehash").await;
        end_playback(&rig.server, session).await;

        let movie: Uuid =
            sqlx::query_scalar("SELECT id FROM movies WHERE identifiers->>'imdb_id' = $1")
                .bind(imdb)
                .fetch_one(&rig.server.pool)
                .await
                .unwrap_or_else(|e| panic!("{case}: no library movie: {e}"));
        let local = rig
            .server
            .admin_client()
            .get(&format!(
                "/api/v1/admin/stream/local?media_type=movie&media_id={movie}"
            ))
            .await;
        assert_eq!(local.status, StatusCode::OK, "{case}: nothing on disk");
        let option: Value = local.json();
        assert_eq!(option["release_key"], "livehash", "{case}: {option}");
    }
}

#[tokio::test]
async fn the_listing_reads_like_torrentio_and_hides_repeats() {
    let mut best = rig_option("besthash");
    best["release_title"] = json!("Stremio.Movie.2025.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos.H265-GRP");
    best["size"] = json!(5 * 1024 * 1024 * 1024_i64);
    best["audio_languages"] = json!(["en", "it"]);
    best["quality"] = json!({
        "resolution": "2160p", "source": "web-dl", "codec": "hevc", "audio": "atmos",
        "is_dolby_vision": true, "is_hdr": true, "is_atmos": true, "release_group": "GRP",
    });
    best["files"] = json!([{ "id": 3, "path": "Stremio Movie/Stremio.Movie.mkv", "size": 5_000 }]);
    let mut repeat = best.clone();
    repeat["id"] = json!("opt-repeat");
    repeat["release_title"] = json!("Stremio Movie 2025 2160p WEB-DL DV HDR DDP5 1 Atmos H265-GRP");
    let mut nzb = rig_option("nzbhash");
    nzb["release_title"] = json!("Stremio.Movie.2025.1080p.BluRay.x264-NZB");
    nzb["size"] = json!(700 * 1024 * 1024_i64);
    nzb["debrid_provider"] = json!("usenet");
    nzb["source_type"] = json!("usenet");
    nzb["cached"] = json!(false);
    nzb["availability"] = json!("uncached");
    nzb["group"] = json!("played");
    nzb["quality"] = json!({ "resolution": "1080p", "source": "bluray", "codec": "avc" });
    let rig = stremio_rig(json!([best, repeat, nzb])).await;
    library_movie(&rig).await;

    let listed = streams(&rig, IMDB).await;

    let shown: Vec<(&str, &str)> = listed
        .iter()
        .map(|s| (s["name"].as_str().unwrap(), s["title"].as_str().unwrap()))
        .collect();
    assert_eq!(
        shown,
        [
            (
                "Kobbler\n4K DV | HDR",
                "Stremio.Movie.2025.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos.H265-GRP\n\
                 Stremio.Movie.mkv\n\
                 💾 5.0 GB ⚙️ test\n\
                 🇬🇧 / 🇮🇹",
            ),
            (
                "Kobbler ⏳\n1080p",
                "Stremio.Movie.2025.1080p.BluRay.x264-NZB\n\
                 💾 700 MB ⚙️ test ⭐ Played",
            ),
        ]
    );
    let hints = &listed[0]["behaviorHints"];
    assert_eq!(hints["filename"], "Stremio.Movie.mkv", "{hints}");
    assert_eq!(hints["videoSize"], 5_000, "{hints}");
    assert_eq!(hints["bingeGroup"], "kobbler-realdebrid-2160p", "{hints}");
}

#[tokio::test]
async fn the_release_on_disk_is_listed_first() {
    let rig = stremio_rig(json!([rig_option("deadhash"), rig_option("livehash")])).await;
    library_movie(&rig).await;
    fail_resolves_of(&rig, "deadhash").await;
    let session = follow(&rig, &listed(&rig, IMDB).await).await;
    rig.wait_for_complete("livehash").await;
    end_playback(&rig.server, session).await;

    let listed = streams(&rig, IMDB).await;

    assert!(
        listed[0]["url"].as_str().unwrap().contains("opt-livehash"),
        "{listed:?}"
    );
    let name = listed[0]["name"].as_str().unwrap();
    assert!(name.starts_with("Kobbler 📀\n"), "{name}");
    assert_eq!(listed.len(), 2, "{listed:?}");
}

/// A cached option for the rig's file, with a title of its own so it is no repeat.
fn rig_option(release_key: &str) -> Value {
    json!({
        "id": format!("opt-{release_key}"),
        "release_title": format!("Stremio.Movie.2025.1080p.{release_key}"),
        "size": 1,
        "indexer": "test",
        "release_key": release_key,
        "total_score": 1.0,
        "match_score": 1.0,
        "quality_score": 1.0,
        "debrid_provider": "realdebrid",
        "debrid_provider_id": PROVIDER_ID,
        "cached": true,
        "source_type": "torrent",
        "availability": "ready"
    })
}

async fn play_stremio(rig: &Rig, session: Uuid, range: &str) -> Vec<u8> {
    let resp = reqwest::Client::new()
        .get(format!(
            "{}/stremio/{STREMIO_KEY}/file/{session}",
            rig.server.api_url
        ))
        .header(reqwest::header::RANGE, range)
        .send()
        .await
        .unwrap();
    assert!(resp.status().is_success(), "{}", resp.status());
    resp.bytes().await.unwrap().to_vec()
}

async fn tmdb(rig: &Rig) -> MockServer {
    let tmdb = MockServer::start().await;
    sqlx::query(
        "UPDATE video_metadata_providers
         SET config = jsonb_build_object('api_key', 'test-tmdb-key', 'base_url', $1), enabled = true
         WHERE provider_type = 'tmdb'",
    )
    .bind(tmdb.uri())
    .execute(&rig.server.pool)
    .await
    .unwrap();
    for (route, body) in [
        (
            "/find/tt0084787",
            json!({ "movie_results": [{ "id": 1091 }], "tv_results": [] }),
        ),
        (
            "/movie/1091",
            json!({ "id": 1091, "title": "The Thing", "release_date": "1982-06-25", "genres": [] }),
        ),
    ] {
        Mock::given(method("GET"))
            .and(path(route))
            .respond_with(ResponseTemplate::new(200).set_body_json(body))
            .mount(&tmdb)
            .await;
    }
    tmdb
}

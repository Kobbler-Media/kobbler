//! Every path that asks Kobload for a movie or an episode sends the title's
//! alternate names, with and without a leading "The", and titles that are not
//! in the library get theirs from TMDB once, through the metadata cache.

use crate::common::library_want_rig::{
    LibraryWantRig, SHOW_IMDB_ID, library_movie, library_show, library_want_rig,
};
use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::movie_want::MovieWantHandler;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const MOVIE_ALTERNATES: &[&str] = &["La Cosa", "Thing"];
const SHOW_ALTERNATES: &[&str] = &["Office (US)", "Office"];

fn assert_alternates(entry: &str, want: &Value, expected: &[&str], primary: &str) {
    let titles: Vec<&str> = want["alternate_titles"]
        .as_array()
        .unwrap_or_else(|| panic!("{entry}: no alternate_titles in {want}"))
        .iter()
        .map(|t| t.as_str().unwrap())
        .collect();
    for title in expected {
        assert!(titles.contains(title), "{entry}: {title} not in {titles:?}");
    }
    assert!(
        !titles.contains(&primary),
        "{entry}: the title itself is not an alternate: {titles:?}"
    );
}

#[tokio::test]
async fn library_movie_wants_carry_alternate_titles() {
    let rig = library_want_rig().await;
    let movie = library_movie(&rig.server.pool, "tt0084787").await;

    let handler = MovieWantHandler::new(
        rig.server.pool.clone(),
        rig.server.runtime_config.clone(),
        rig.server.nats_publisher.clone(),
        rig.server.library_events.clone(),
    );
    let tip = stream_tip(&rig.server).await;
    handler
        .execute(
            Uuid::now_v7(),
            json!({ "movie_id": movie }),
            CancellationToken::new(),
        )
        .await
        .unwrap();
    let sent = want_requests_since(&rig.server, tip, &movie.to_string()).await;
    let job = sent.last().expect("movie_want published nothing")["media_want"].clone();

    let entries = [
        ("movie_want", job),
        (
            "movie release search",
            rig.release_search(&format!("/api/v1/admin/movies/{movie}/releases"))
                .await,
        ),
        (
            "stream search",
            rig.stream_search(json!({ "movie_id": movie })).await,
        ),
        ("stremio", rig.stremio("movie", "tt0084787").await),
    ];
    for (entry, want) in entries {
        assert_alternates(entry, &want, MOVIE_ALTERNATES, "The Thing");
    }
}

#[tokio::test]
async fn library_show_wants_carry_alternate_titles() {
    let rig = library_want_rig().await;
    let (show, season, episode) = library_show(&rig.server.pool).await;
    for (entry, want) in rig.show_wants(show, season, episode).await {
        assert_alternates(entry, &want, SHOW_ALTERNATES, "The Office");
    }
}

async fn tmdb(rig: &LibraryWantRig) -> MockServer {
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

    let routes = [
        (
            "/movie/1091/alternative_titles",
            json!({ "id": 1091, "titles": [
                { "iso_3166_1": "US", "title": "La Cosa" },
                { "iso_3166_1": "FR", "title": "The Thing (FR)" },
            ]}),
        ),
        (
            "/tv/2316/alternative_titles",
            json!({ "id": 2316, "results": [{ "iso_3166_1": "US", "title": "Office (US)" }]}),
        ),
        (
            "/find/tt0084787",
            json!({ "movie_results": [{ "id": 1091 }], "tv_results": [] }),
        ),
        (
            "/find/tt0386676",
            json!({ "movie_results": [], "tv_results": [{ "id": 2316 }] }),
        ),
        (
            "/movie/1091",
            json!({ "id": 1091, "title": "The Thing", "release_date": "1982-06-25", "genres": [] }),
        ),
        (
            "/tv/2316",
            json!({ "id": 2316, "name": "The Office", "first_air_date": "2005-03-24", "genres": [] }),
        ),
    ];
    for (route, body) in routes {
        Mock::given(method("GET"))
            .and(path(route))
            .respond_with(ResponseTemplate::new(200).set_body_json(body))
            .mount(&tmdb)
            .await;
    }
    tmdb
}

async fn tmdb_calls(tmdb: &MockServer, route: &str) -> usize {
    tmdb.received_requests()
        .await
        .unwrap()
        .iter()
        .filter(|r| r.url.path() == route)
        .count()
}

/// Discover and Stremio titles that are not in the library: the alternates
/// come from TMDB, which is asked once per title however often it is searched.
#[tokio::test]
async fn unlisted_titles_fetch_alternates_once_through_the_cache() {
    let rig = library_want_rig().await;
    let tmdb = tmdb(&rig).await;

    let discover_movie = json!({ "title": "The Thing", "tmdb_id": 1091, "media_type": "movie" });
    let discover_show = json!({
        "title": "The Office", "tmdb_id": 2316, "media_type": "tv", "season": 1, "episode": 1,
    });
    for round in 0..2 {
        let entries = [
            (
                "discover movie",
                rig.stream_search(discover_movie.clone()).await,
                MOVIE_ALTERNATES,
                "The Thing",
            ),
            (
                "discover episode",
                rig.stream_search(discover_show.clone()).await,
                SHOW_ALTERNATES,
                "The Office",
            ),
            (
                "stremio movie",
                rig.stremio("movie", "tt0084787").await,
                MOVIE_ALTERNATES,
                "The Thing",
            ),
            (
                "stremio episode",
                rig.stremio("series", &format!("{SHOW_IMDB_ID}:1:1")).await,
                SHOW_ALTERNATES,
                "The Office",
            ),
        ];
        for (entry, want, expected, primary) in entries {
            assert_alternates(&format!("{entry} #{round}"), &want, expected, primary);
        }
    }

    assert_eq!(tmdb_calls(&tmdb, "/movie/1091/alternative_titles").await, 1);
    assert_eq!(tmdb_calls(&tmdb, "/tv/2316/alternative_titles").await, 1);
}

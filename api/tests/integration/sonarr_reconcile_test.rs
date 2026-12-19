use crate::common::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::{tv_episodes, tv_seasons, tv_shows};
use kobbler_jobs::handlers::migration_episode_reconcile::MigrationEpisodeReconcileHandler;
use serde_json::{Value, json};
use time::macros::date;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

/// A TMDB-numbered season: (episode, air date, want status before the reconcile).
async fn seed_season(
    server: &TestServer,
    episodes: &[(i32, time::Date, &str)],
) -> (Uuid, Vec<Uuid>) {
    let show_id = tv_shows::create(
        &server.pool,
        tv_shows::TvShowInput {
            title: "Numbered Differently".into(),
            auto_want_mode: Some("none".into()),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let season_id = tv_seasons::upsert(
        &server.pool,
        tv_seasons::SeasonInput {
            show_id,
            season_identifier: "1".into(),
            season_sort_order: 1,
            title: None,
            description: None,
            images: None,
            air_date: None,
            episode_count: None,
            is_special: false,
            auto_want_mode: "inherit".into(),
        },
    )
    .await
    .unwrap();
    let mut ids = Vec::new();
    for (n, aired, status) in episodes {
        let id = tv_episodes::create(
            &server.pool,
            tv_episodes::EpisodeInput {
                season_id,
                episode_identifier: n.to_string(),
                episode_sort_order: *n,
                title: None,
                description: None,
                images: None,
                air_date: Some(*aired),
                air_time: None,
                runtime: None,
                identifiers: json!({}),
                country: None,
            },
        )
        .await
        .unwrap();
        tv_episodes::set_want_status(&server.pool, id, status)
            .await
            .unwrap();
        ids.push(id);
    }
    (show_id, ids)
}

fn sonarr(season: i32, episode: i32, aired: &str, has_file: bool) -> Value {
    json!({
        "seasonNumber": season, "episodeNumber": episode, "airDate": aired,
        "hasFile": has_file, "monitored": true,
    })
}

async fn reconcile(server: &TestServer, show_id: Uuid, episodes: Value) {
    let mock = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v3/episode"))
        .respond_with(ResponseTemplate::new(200).set_body_json(episodes))
        .mount(&mock)
        .await;
    MigrationEpisodeReconcileHandler::new(server.pool.clone(), server.nats_publisher.clone())
        .execute(
            Uuid::now_v7(),
            json!({
                "show_id": show_id, "sonarr_url": mock.uri(), "sonarr_api_key": "k",
                "sonarr_series_id": 1,
            }),
            CancellationToken::new(),
        )
        .await
        .unwrap();
}

async fn statuses(server: &TestServer, ids: &[Uuid]) -> Vec<String> {
    let mut out = Vec::new();
    for id in ids {
        let row = tv_episodes::get(&server.pool, *id).await.unwrap().unwrap();
        out.push(row.want_status);
    }
    out
}

#[tokio::test]
async fn sonarr_episodes_land_on_the_tmdb_episode_that_aired_that_day() {
    let server = TestServer::start_api_only().await;
    let (show, eps) = seed_season(
        &server,
        &[
            (1, date!(2026 - 01 - 05), "wanted"),
            (2, date!(2026 - 01 - 12), "none"),
            (3, date!(2026 - 01 - 19), "wanted"),
        ],
    )
    .await;

    // TVDB splits the double premiere in two and starts season 2 a week early.
    reconcile(
        &server,
        show,
        json!([
            sonarr(1, 1, "2026-01-05", true),
            sonarr(1, 2, "2026-01-05", true),
            sonarr(1, 3, "2026-01-12", false),
            sonarr(2, 1, "2026-01-19", true),
        ]),
    )
    .await;

    assert_eq!(statuses(&server, &eps).await, ["none", "wanted", "none"]);
}

#[tokio::test]
async fn matching_numbers_and_dates_still_reconcile() {
    let server = TestServer::start_api_only().await;
    let (show, eps) = seed_season(
        &server,
        &[
            (1, date!(2026 - 01 - 05), "wanted"),
            (2, date!(2026 - 01 - 12), "none"),
        ],
    )
    .await;

    reconcile(
        &server,
        show,
        json!([
            sonarr(1, 1, "2026-01-05", true),
            sonarr(1, 2, "2026-01-13", false)
        ]),
    )
    .await;

    assert_eq!(statuses(&server, &eps).await, ["none", "wanted"]);
}

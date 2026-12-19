//! A library title wanted through every path that asks Kobload for it, with
//! Kobload mocked so each path's `media_want` can be read back.

use super::*;
use kobbler_db::queue::worker::JobHandler;
use kobbler_jobs::handlers::tv_want::TvWantHandler;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use wiremock::matchers::{method, path, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

pub const SHOW_IMDB_ID: &str = "tt0386676";

pub fn show_identifiers() -> Value {
    json!({ "tmdb_id": "2316", "tvdb_id": "73244", "imdb_id": SHOW_IMDB_ID, "tvmaze_id": "526" })
}

pub struct LibraryWantRig {
    pub server: TestServer,
    pub kobload: MockServer,
    pub stremio_key: String,
}

pub async fn library_want_rig() -> LibraryWantRig {
    let kobload = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path_regex("/api/v1/stream/search$"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "options": [] })))
        .mount(&kobload)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v1/search"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "results": [] })))
        .mount(&kobload)
        .await;

    let server = TestServer::start_api_only().await;
    configure_kobload_at(&server, &kobload.uri()).await;
    let user: Uuid = sqlx::query_scalar("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
        .fetch_one(&server.pool)
        .await
        .unwrap();
    let stremio_key = format!("alt-{}", Uuid::now_v7().simple());
    sqlx::query("INSERT INTO stremio_api_keys (user_id, api_key) VALUES ($1, $2)")
        .bind(user)
        .bind(&stremio_key)
        .execute(&server.pool)
        .await
        .unwrap();
    LibraryWantRig {
        server,
        kobload,
        stremio_key,
    }
}

impl LibraryWantRig {
    pub async fn sent_to_kobload(&self, suffix: &str) -> Value {
        let requests = self.kobload.received_requests().await.unwrap();
        let last = requests
            .iter()
            .rev()
            .find(|r| r.url.path().ends_with(suffix))
            .unwrap_or_else(|| panic!("nothing sent to {suffix}"));
        serde_json::from_slice::<Value>(&last.body).unwrap()["media_want"].clone()
    }

    pub async fn stream_search(&self, body: Value) -> Value {
        self.server
            .admin_client()
            .post_json("/api/v1/admin/stream/search", &body)
            .await
            .assert_ok();
        self.sent_to_kobload("/stream/search").await
    }

    pub async fn release_search(&self, route: &str) -> Value {
        self.server.admin_client().get(route).await.assert_ok();
        self.sent_to_kobload("/api/v1/search").await
    }

    pub async fn stremio(&self, kind: &str, id: &str) -> Value {
        TestClient::new(&self.server.api_url)
            .get(&format!(
                "/stremio/{}/stream/{kind}/{id}.json",
                self.stremio_key
            ))
            .await
            .assert_ok();
        self.sent_to_kobload("/stream/search").await
    }

    /// The `media_want` of every path that wants a library episode, by path.
    pub async fn show_wants(
        &self,
        show: Uuid,
        season: Uuid,
        episode: Uuid,
    ) -> Vec<(&'static str, Value)> {
        let tip = stream_tip(&self.server).await;
        TvWantHandler::new(
            self.server.pool.clone(),
            self.server.runtime_config.clone(),
            self.server.nats_publisher.clone(),
            self.server.library_events.clone(),
        )
        .execute(
            Uuid::now_v7(),
            json!({ "show_id": show, "season_id": season, "episode_ids": [episode] }),
            CancellationToken::new(),
        )
        .await
        .unwrap();
        let sent = want_requests_since(&self.server, tip, &season.to_string()).await;
        let job = sent.last().expect("tv_want published nothing")["media_want"].clone();

        let built = self
            .server
            .admin_client()
            .post_json(
                "/api/v1/providers/library/build-media-want",
                &json!({ "show_id": show, "season_id": season }),
            )
            .await;
        built.assert_ok();

        vec![
            ("tv_want", job),
            ("build-media-want", built.json()),
            (
                "episode release search",
                self.release_search(&format!("/api/v1/admin/tv/episodes/{episode}/releases"))
                    .await,
            ),
            (
                "stream search",
                self.stream_search(json!({ "episode_id": episode })).await,
            ),
            (
                "stremio",
                self.stremio("series", &format!("{SHOW_IMDB_ID}:1:1")).await,
            ),
        ]
    }
}

pub async fn library_movie(pool: &sqlx::PgPool, imdb_id: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO movies (id, title, year, identifiers, alternate_titles, enriched_at)
         VALUES ($1, 'The Thing', 1982, $2, ARRAY['La Cosa'], NOW())",
    )
    .bind(id)
    .bind(json!({ "tmdb_id": "1091", "imdb_id": imdb_id }))
    .execute(pool)
    .await
    .unwrap();
    id
}

/// Returns (show, season, episode).
pub async fn library_show(pool: &sqlx::PgPool) -> (Uuid, Uuid, Uuid) {
    let show = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_shows (id, title, year, identifiers, alternate_titles)
         VALUES ($1, 'The Office', 2005, $2, ARRAY['Office (US)'])",
    )
    .bind(show)
    .bind(show_identifiers())
    .execute(pool)
    .await
    .unwrap();
    let season = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_seasons (id, show_id, season_identifier, season_sort_order, is_special)
         VALUES ($1, $2, '1', 1, false)",
    )
    .bind(season)
    .bind(show)
    .execute(pool)
    .await
    .unwrap();
    let episode = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO tv_episodes (id, season_id, episode_identifier, episode_sort_order, title)
         VALUES ($1, $2, '1', 1, 'Pilot')",
    )
    .bind(episode)
    .bind(season)
    .execute(pool)
    .await
    .unwrap();
    (show, season, episode)
}

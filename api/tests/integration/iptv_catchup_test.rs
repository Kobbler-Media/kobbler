//! Playing a past programme: from the stream being watched, and only once the provider has
//! answered for it.

use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::path_regex;
use wiremock::{Mock, MockServer, ResponseTemplate};

use crate::common::iptv_rig::{Source, add_source, iptv_channel};
use crate::common::*;

struct Rig {
    server: TestServer,
    provider: MockServer,
    channel: Uuid,
    programme: Uuid,
    /// Streams 2 and 3 of the channel, the ones with an archive.
    archived: [Uuid; 2],
}

async fn rig() -> Rig {
    let server = TestServer::start_api_only().await;
    let provider = MockServer::start().await;
    let channel = iptv_channel(&server, &provider, b"live").await;
    let mut archived = Vec::new();
    for stream in [2, 3] {
        archived.push(
            add_source(
                &server,
                channel,
                &provider.uri(),
                Source {
                    stream,
                    metadata: Some(json!({ "tv_archive": "1", "tv_archive_duration": "2" })),
                    ..Default::default()
                },
            )
            .await,
        );
    }
    let programme = Uuid::new_v4();
    sqlx::query("INSERT INTO iptv_epg (id, channel_id, title, start_time, stop_time, categories) VALUES ($1, $2, 'The News', now() - interval '1 hour', now() + interval '1 hour', '{}'::text[])")
        .bind(programme)
        .bind(channel)
        .execute(&server.pool)
        .await
        .unwrap();
    Rig {
        server,
        provider,
        channel,
        programme,
        archived: archived.try_into().unwrap(),
    }
}

impl Rig {
    async fn answer(&self, path: &str, response: ResponseTemplate) {
        Mock::given(path_regex(path))
            .respond_with(response)
            .mount(&self.provider)
            .await;
    }

    async fn ask(&self, source: Option<Uuid>) -> (StatusCode, Value) {
        let response = self
            .server
            .admin_client()
            .post_json(
                "/api/v1/admin/iptv/catchup",
                &json!({ "channel_id": self.channel, "epg_id": self.programme, "source_id": source }),
            )
            .await;
        (response.status, response.json())
    }
}

fn video() -> ResponseTemplate {
    ResponseTemplate::new(206).set_body_raw(b"G".to_vec(), "video/mp2t")
}

fn played(answer: &(StatusCode, Value)) -> &str {
    assert_eq!(answer.0, StatusCode::OK, "{}", answer.1);
    answer.1["direct_url"].as_str().unwrap()
}

#[tokio::test]
async fn a_programme_comes_from_the_stream_being_watched() {
    let rig = rig().await;
    rig.answer("^/timeshift/", video()).await;
    for (stream, source) in [(2, rig.archived[0]), (3, rig.archived[1])] {
        let answer = rig.ask(Some(source)).await;
        assert!(
            played(&answer).ends_with(&format!("/{stream}.ts")),
            "{answer:?}"
        );
    }
    assert!(rig.ask(None).await.1["direct_url"].is_string());
}

#[tokio::test]
async fn another_stream_stands_in_for_one_that_did_not_keep_the_programme() {
    let rig = rig().await;
    rig.answer("/3\\.ts$", video()).await;
    let answer = rig.ask(Some(rig.archived[0])).await;
    assert!(played(&answer).ends_with("/3.ts"), "{answer:?}");
}

#[tokio::test]
async fn a_redirect_counts_only_when_what_it_leads_to_plays() {
    let rig = rig().await;
    rig.answer(
        "^/timeshift/",
        ResponseTemplate::new(302).insert_header("location", "/edge"),
    )
    .await;
    rig.answer("^/edge", ResponseTemplate::new(505)).await;
    rig.answer("^/streaming/timeshift.php", video()).await;

    let answer = rig.ask(Some(rig.archived[0])).await;
    assert!(
        played(&answer).contains("/streaming/timeshift.php"),
        "{answer:?}"
    );

    // The address that worked is remembered, so the next one is asked for only once.
    let before = rig.provider.received_requests().await.unwrap().len();
    rig.ask(Some(rig.archived[0])).await;
    assert_eq!(
        rig.provider.received_requests().await.unwrap().len(),
        before + 1
    );
}

#[tokio::test]
async fn a_programme_nobody_kept_is_refused() {
    let rig = rig().await;
    rig.answer(
        "timeshift",
        ResponseTemplate::new(200).set_body_raw(b"<html>gone</html>".to_vec(), "text/html"),
    )
    .await;
    assert_eq!(rig.ask(None).await.0, StatusCode::NOT_FOUND);
}

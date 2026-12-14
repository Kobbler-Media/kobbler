//! One file can hold two episodes. An import that links only the first leaves the
//! second looking missing, and Kobload then downloads the pair again.

use crate::common::*;
use api::repositories::tv_episode_files;
use serde_json::{Value, json};
use uuid::Uuid;
use wiremock::matchers::{method, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

struct Season {
    server: TestServer,
    _kobload: MockServer,
    show_id: Uuid,
    season_id: Uuid,
    episodes: [Uuid; 2],
}

async fn created(server: &TestServer, path: &str, body: Value) -> Uuid {
    let row: Value = server.admin_client().post_json(path, &body).await.json();
    row["id"].as_str().unwrap().parse().unwrap()
}

async fn season() -> Season {
    let kobload = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path_regex(r"^/api/v1/downloads/.+/files/.+$"))
        .respond_with(ResponseTemplate::new(200).set_body_bytes(vec![0u8; 2048]))
        .mount(&kobload)
        .await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(204))
        .mount(&kobload)
        .await;

    let server = TestServer::start_api_only().await;
    server
        .admin_client()
        .patch_json(
            "/api/v1/admin/config",
            &json!({ "kobload_base_url": kobload.uri(), "kobload_api_key": "test-key" }),
        )
        .await
        .assert_ok();

    let show_id = created(
        &server,
        "/api/v1/admin/tv/shows",
        json!({ "title": "Pair Show" }),
    )
    .await;
    let season_id = created(
        &server,
        &format!("/api/v1/admin/tv/shows/{show_id}/seasons"),
        json!({ "season_identifier": "1", "season_sort_order": 1 }),
    )
    .await;
    let mut episodes = [Uuid::nil(); 2];
    for (slot, n) in episodes.iter_mut().zip(1..) {
        *slot = created(
            &server,
            &format!("/api/v1/admin/tv/seasons/{season_id}/episodes"),
            json!({ "episode_identifier": n.to_string(), "episode_sort_order": n, "title": format!("Ep {n}") }),
        )
        .await;
    }
    Season {
        server,
        _kobload: kobload,
        show_id,
        season_id,
        episodes,
    }
}

impl Season {
    async fn import(&self, file: Value, release_episodes: Option<&[u32]>) {
        let mut event = json!({
            "download_id": Uuid::now_v7(),
            "status": "completed",
            "name": "Pair.Show.S01E01E02.1080p.WEB-DL-GRP",
            "metadata": {
                "source_type": "tv_season",
                "show_id": self.show_id,
                "season_id": self.season_id,
                "episode_map": { "1": self.episodes[0], "2": self.episodes[1] },
            },
            "files": [file],
        });
        if let Some(episodes) = release_episodes {
            event["release_interpretation"] = json!({
                "title": "Pair Show",
                "media": tv(episodes),
                "quality": nats_jobs::ParsedQuality::default(),
                "flags": nats_jobs::ReleaseFlags::default(),
                "confidence": 0.9,
            });
        }
        self.server
            .api_client()
            .post_json(
                &format!("/api/v1/ingest/{}", self.server.ingest_token),
                &event,
            )
            .await
            .assert_success();
        self.server.process_pending_ingest_jobs().await;
    }

    async fn files_of(&self, episode: usize) -> Vec<Uuid> {
        tv_episode_files::list_by_episode(&self.server.pool, self.episodes[episode])
            .await
            .unwrap()
            .into_iter()
            .map(|f| f.id)
            .collect()
    }
}

fn tv(episodes: &[u32]) -> Value {
    json!({ "type": "tv", "show_name": "Pair Show", "season": 1, "episodes": episodes })
}

fn video(name: &str, matched: &str, parsed: Option<&[u32]>) -> Value {
    let mut file = json!({
        "path": name,
        "size": 2048,
        "extension": "mkv",
        "matched_episode": matched,
        "classification": { "role": "main_content", "confidence": 0.9 },
    });
    if let Some(episodes) = parsed {
        file["classification"]["parsed"] = tv(episodes);
    }
    file
}

#[tokio::test]
async fn a_two_episode_file_is_linked_to_both_episodes() {
    let season = season().await;

    season
        .import(video("Pair.Show.S01E01E02.mkv", "1", Some(&[1, 2])), None)
        .await;

    let first = season.files_of(0).await;
    assert_eq!(first.len(), 1);
    assert_eq!(season.files_of(1).await, first);
}

#[tokio::test]
async fn an_obfuscated_two_episode_file_takes_its_episodes_from_the_release() {
    let season = season().await;

    season
        .import(video("lKpE5HBn7S0zOLkyd95Y.mkv", "1", None), Some(&[1, 2]))
        .await;

    let first = season.files_of(0).await;
    assert_eq!(first.len(), 1);
    assert_eq!(season.files_of(1).await, first);
}

#[tokio::test]
async fn a_match_that_disagrees_with_the_title_is_taken_as_it_is() {
    let season = season().await;

    season
        .import(video("Pair.Show.S01E01E02.mkv", "2", Some(&[1, 2])), None)
        .await;

    assert!(season.files_of(0).await.is_empty());
    assert_eq!(season.files_of(1).await.len(), 1);
}

#[tokio::test]
async fn a_two_episode_file_leaves_the_second_episodes_own_file_alone() {
    let season = season().await;
    season
        .import(video("Pair.Show.S01E02.mkv", "2", Some(&[2])), None)
        .await;
    let own = season.files_of(1).await;
    assert_eq!(own.len(), 1);

    season
        .import(video("Pair.Show.S01E01E02.mkv", "1", Some(&[1, 2])), None)
        .await;

    assert_eq!(season.files_of(0).await.len(), 1);
    assert_eq!(season.files_of(1).await, own);
}

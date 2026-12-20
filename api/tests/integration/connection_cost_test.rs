//! nginx opens a connection for each request it passes on, and they are accepted one at a
//! time, so whatever a new connection costs is a ceiling on the whole server.

use std::time::{Duration, Instant};

use crate::common::*;

const REQUESTS: u32 = 50;

async fn time_requests(client: &reqwest::Client, url: &str) -> Duration {
    client.get(url).send().await.unwrap();
    let start = Instant::now();
    for _ in 0..REQUESTS {
        let resp = client.get(url).send().await.unwrap();
        assert!(resp.status().is_success());
        resp.bytes().await.unwrap();
    }
    start.elapsed()
}

#[tokio::test]
async fn a_new_connection_costs_little_more_than_a_request() {
    let server = TestServer::start_api_only().await;
    let url = format!("{}/health", server.api_url);
    let kept = time_requests(&reqwest::Client::new(), &url).await;
    let unpooled = reqwest::Client::builder()
        .pool_max_idle_per_host(0)
        .build()
        .unwrap();
    let opened = time_requests(&unpooled, &url).await;
    assert!(
        opened < kept * 5 + Duration::from_millis(5) * REQUESTS,
        "{REQUESTS} requests took {opened:?} on new connections, {kept:?} on one"
    );
}

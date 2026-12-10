//! Taking a download off the list leaves its client and files alone: what it fetched may
//! already be in the library.

use crate::common::*;
use reqwest::StatusCode;
use uuid::Uuid;
use wiremock::matchers::{method, path, query_param_is_missing};
use wiremock::{Mock, MockServer, ResponseTemplate};

async fn kobload(server: &TestServer) -> MockServer {
    let mock = MockServer::start().await;
    configure_kobload_at(server, &mock.uri()).await;
    mock
}

#[tokio::test]
async fn removing_a_download_drops_it_from_kobload_without_cancelling_it() {
    let server = TestServer::start_api_only().await;
    let mock = kobload(&server).await;
    let id = Uuid::now_v7();
    Mock::given(method("DELETE"))
        .and(path(format!("/api/v1/downloads/{id}")))
        .and(query_param_is_missing("cancel"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&mock)
        .await;

    server
        .admin_client()
        .delete(&format!("/api/v1/admin/downloads/{id}"))
        .await
        .assert_status(StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn removing_a_download_kobload_no_longer_has_is_not_found() {
    let server = TestServer::start_api_only().await;
    let mock = kobload(&server).await;
    Mock::given(method("DELETE"))
        .respond_with(ResponseTemplate::new(404))
        .mount(&mock)
        .await;

    server
        .admin_client()
        .delete(&format!("/api/v1/admin/downloads/{}", Uuid::now_v7()))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_viewer_cannot_remove_a_download() {
    let server = TestServer::start_api_only().await;
    let mock = kobload(&server).await;
    Mock::given(method("DELETE"))
        .respond_with(ResponseTemplate::new(204))
        .expect(0)
        .mount(&mock)
        .await;
    let viewer = create_user_client(&server, "viewer@test.com", "viewer").await;

    viewer
        .delete(&format!("/api/v1/admin/downloads/{}", Uuid::now_v7()))
        .await
        .assert_status(StatusCode::FORBIDDEN);
}

use crate::common::*;
use reqwest::StatusCode;

// The test harness uses SqlFallbackBackend, whose book facet lookup errors, so the
// route answers 500 rather than 404. Film and show facets come from SQL and are
// covered in filtered_alphabet_test.

#[tokio::test]
async fn book_facets_route_is_registered() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    let resp = client.get("/api/v1/library/books/facets").await;
    resp.assert_status(StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test]
async fn movie_facets_route_is_registered() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    client.get("/api/v1/admin/movies/facets").await.assert_ok();
}

#[tokio::test]
async fn tv_facets_route_is_registered() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    client
        .get("/api/v1/admin/tv/shows/facets")
        .await
        .assert_ok();
}

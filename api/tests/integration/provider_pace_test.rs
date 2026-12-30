//! A provider that asks for a break gets it from everything that would have asked it.

use kobbler_metadata::metadata::{MetadataQuery, ProviderRegistry, ProviderUrls};
use kobbler_metadata::video_metadata::VideoProviderError;
use kobbler_metadata::video_metadata::tmdb::TmdbProvider;
use serde_json::json;
use wiremock::{Mock, MockServer, ResponseTemplate, matchers::any};

use crate::common::TestServer;

async fn refusing() -> MockServer {
    let mock = MockServer::start().await;
    Mock::given(any())
        .respond_with(ResponseTemplate::new(429).insert_header("retry-after", "600"))
        .mount(&mock)
        .await;
    mock
}

async fn asked(mock: &MockServer) -> usize {
    mock.received_requests().await.unwrap().len()
}

#[tokio::test]
async fn tmdb_is_left_alone_by_every_kind_of_request() {
    let mock = refusing().await;
    let tmdb = || {
        let config = json!({ "api_key": "k", "base_url": mock.uri() });
        TmdbProvider::new(kobbler_core::http::new_client(), &config)
    };
    let list = tmdb().watch_providers_for_region("US").await.err();
    let title = tmdb().get_movie_alternate_titles("1", "Dune").await.err();
    let page = tmdb().discover_titles("movie", 1, None).await.err();
    for error in [list, title, page] {
        assert!(
            matches!(error, Some(VideoProviderError::RateLimited)),
            "{error:?}"
        );
    }
    assert_eq!(asked(&mock).await, 1);
}

#[tokio::test]
async fn book_providers_are_left_alone_between_searches() {
    let server = TestServer::start_api_only().await;
    for provider in ["openlibrary", "googlebooks", "hardcover"] {
        sqlx::query(
            "UPDATE metadata_providers
             SET enabled = (provider_type = $1), config = '{\"api_key\": \"k\"}'",
        )
        .bind(provider)
        .execute(&server.pool)
        .await
        .unwrap();
        let mock = refusing().await;
        let url = |name| (name == provider).then(|| mock.uri());
        let registry = ProviderRegistry::with_urls(
            server.pool.clone(),
            ProviderUrls {
                openlibrary: url("openlibrary"),
                googlebooks: url("googlebooks"),
                hardcover: url("hardcover"),
                audnexus: None,
            },
        );
        for title in ["Dune", "Emma"] {
            let query = MetadataQuery {
                title: Some(title.to_string()),
                isbn: None,
                authors: vec![],
                asin: None,
                free_text: None,
            };
            assert!(registry.search(&query, None).await.results.is_empty());
        }
        assert_eq!(asked(&mock).await, 1, "{provider}");
    }
}

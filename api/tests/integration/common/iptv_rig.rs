use super::TestServer;
use kobbler_db::repositories::{iptv_channels, iptv_providers, iptv_sources};
use serde_json::Value;
use uuid::Uuid;
use wiremock::matchers::{method, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

pub struct Source {
    /// Ends the live URL, so a test can tell which source was dialled.
    pub stream: i64,
    pub name: &'static str,
    pub quality: Option<&'static str>,
    pub metadata: Option<Value>,
}

impl Default for Source {
    fn default() -> Self {
        Self {
            stream: 1,
            name: "Fields",
            quality: None,
            metadata: None,
        }
    }
}

/// A channel whose one source is a provider serving `stream` for every live URL.
pub async fn iptv_channel(server: &TestServer, provider: &MockServer, stream: &[u8]) -> Uuid {
    Mock::given(method("GET"))
        .and(path_regex("/live/.*\\.ts$"))
        .respond_with(ResponseTemplate::new(200).set_body_raw(stream.to_vec(), "video/mp2t"))
        .mount(provider)
        .await;
    let channel = iptv_channels::create(
        &server.pool,
        iptv_channels::CreateChannel {
            name: "Fields".into(),
            normalized_name: format!("fields {}", Uuid::new_v4()),
            external_id: None,
            language: None,
            country: None,
            category: None,
            icon_url: None,
            epg_channel_id: None,
        },
    )
    .await
    .unwrap();
    add_source(server, channel.id, &provider.uri(), Source::default()).await;
    channel.id
}

/// Another source of `channel`, from an account of its own at `provider_url`.
pub async fn add_source(
    server: &TestServer,
    channel: Uuid,
    provider_url: &str,
    source: Source,
) -> Uuid {
    let provider_row = iptv_providers::create(
        &server.pool,
        iptv_providers::CreateProvider {
            name: format!("p-{}", Uuid::new_v4()),
            url: provider_url.to_string(),
            // Digits of a status code, which must not be read out of an error's URL.
            username: format!("458-{}", Uuid::new_v4()),
            password: "p".into(),
            preferred_format: Some("ts".into()),
            sync_interval_secs: None,
        },
    )
    .await
    .unwrap();
    iptv_sources::upsert(
        &server.pool,
        iptv_sources::UpsertSource {
            channel_id: channel,
            provider_id: provider_row.id,
            remote_stream_id: source.stream,
            remote_category_id: None,
            remote_category_name: None,
            name: source.name.into(),
            icon_url: None,
            epg_channel_id: None,
            stream_type: None,
            quality: source.quality.map(Into::into),
            priority: None,
            match_method: None,
            match_confidence: None,
            metadata: source.metadata,
        },
    )
    .await
    .unwrap()
}

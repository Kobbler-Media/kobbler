//! The NATS connection jobs and events are published on.

use nats_jobs::NatsClient;
use nats_jobs::NatsConfig;
use nats_jobs::Publisher;
use tracing::info;

/// NATS state for the application (required).
#[derive(Clone)]
pub struct NatsState {
    /// The NATS client.
    pub client: NatsClient,
    /// Publisher for enqueuing jobs and publishing events.
    publisher: Publisher,
}

impl NatsState {
    /// Create a new NATS state.
    pub fn new(client: NatsClient) -> Self {
        let publisher = Publisher::new(client.clone(), "kobbler");
        Self { client, publisher }
    }

    /// Get the publisher for enqueuing jobs.
    pub fn publisher(&self) -> &Publisher {
        &self.publisher
    }
}

/// Initialize NATS connection (required for startup).
pub async fn init_nats() -> Result<NatsClient, String> {
    let config = NatsConfig::from_env("kobbler");

    match NatsClient::try_connect(&config).await {
        Some(client) => {
            info!("Connected to NATS at {}", config.url);
            Ok(client)
        }
        None => Err(format!(
            "Failed to connect to NATS at {}. NATS is required for job processing.",
            config.url
        )),
    }
}

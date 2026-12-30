//! Shared HTTP client configuration, and one pace per outside service.
//!
//! All outbound HTTP clients should use `new_client()` to get a clone of the
//! shared application-wide client. This ensures consistent headers and
//! connection pooling across the application.
//!
//! `reqwest::Client` uses `Arc` internally, so cloning is cheap — all clones
//! share the same connection pool.

use dashmap::DashMap;
use kob_pace::{Pace, Rate};
use reqwest::{Client, ClientBuilder, RequestBuilder, Response};
use std::future::Future;
use std::sync::LazyLock;
use std::time::Duration;

pub use kob_pace::SendError;

/// An outside API, and how many requests a minute everything here may send it.
pub struct Service {
    pub id: &'static str,
    per_minute: u32,
}

pub mod services {
    use super::Service;

    const fn service(id: &'static str, per_minute: u32) -> Service {
        Service { id, per_minute }
    }

    // Documented as 60 a minute.
    pub const HARDCOVER: Service = service("hardcover", 60);
    // No number given, only a request to be polite.
    pub const OPENLIBRARY: Service = service("openlibrary", 100);
    // The public quota is shared by everyone without a key.
    pub const GOOGLEBOOKS: Service = service("googlebooks", 60);
    // A small community project.
    pub const AUDNEXUS: Service = service("audnexus", 30);
    // Allows about 50 a second.
    pub const TMDB: Service = service("tmdb", 1200);
    pub const TVDB: Service = service("tvdb", 120);
    // Documented as 20 every 10 seconds.
    pub const TVMAZE: Service = service("tvmaze", 120);
    // The free tier is 1000 a day.
    pub const OMDB: Service = service("omdb", 60);
    pub const THESPORTSDB: Service = service("thesportsdb", 60);
    // Documented as 40 every 10 seconds.
    pub const OPENSUBTITLES: Service = service("opensubtitles", 40);
}

/// How long a request waits out a service's pause before it fails as rate limited.
const PATIENCE: Duration = Duration::from_secs(5 * 60);

/// Sending in turn with everything else here that asks the same service. A 429 pauses the
/// service for as long as it says and comes back as [`SendError::Paused`].
pub trait Paced {
    fn send_to(self, service: &Service)
    -> impl Future<Output = Result<Response, SendError>> + Send;

    /// For a source with no known limit, which is still left alone when it refuses.
    fn send_to_host(self) -> impl Future<Output = Result<Response, SendError>> + Send;
}

impl Paced for RequestBuilder {
    async fn send_to(self, service: &Service) -> Result<Response, SendError> {
        let rate = Rate::per_minute(service.per_minute);
        Pace::shared()
            .send(self, Some(service.id), rate, PATIENCE)
            .await
    }

    async fn send_to_host(self) -> Result<Response, SendError> {
        Pace::shared()
            .send(self, None, Rate::UNLIMITED, PATIENCE)
            .await
    }
}

/// A shared value per tokio runtime: the server has one runtime, but every test
/// has its own. A pooled connection is driven by a task on the runtime that
/// opened it, so another runtime handed that connection waits on one it does not
/// drive.
pub struct PerRuntime<T> {
    build: fn() -> T,
    values: LazyLock<DashMap<Option<tokio::runtime::Id>, T>>,
}

impl<T: Clone> PerRuntime<T> {
    pub const fn new(build: fn() -> T) -> Self {
        Self {
            build,
            values: LazyLock::new(DashMap::new),
        }
    }

    pub fn get(&self) -> T {
        let runtime = tokio::runtime::Handle::try_current().ok().map(|h| h.id());
        self.values
            .entry(runtime)
            .or_insert_with(self.build)
            .clone()
    }
}

/// Shared application-wide HTTP client.
///
/// Single connection pool reused by all callers of `new_client()`.
static SHARED_CLIENT: PerRuntime<Client> = PerRuntime::new(|| {
    builder()
        .user_agent("Kobbler/1.0")
        .build()
        .expect("Failed to create HTTP client")
});

/// How long a streamed response may go without producing bytes before it is
/// treated as dead. Generous enough to cover a GPU service queueing behind
/// another job before its first chunk.
const STREAM_IDLE_TIMEOUT: Duration = Duration::from_secs(120);

/// Shared client for responses that are CONSUMED AS A STREAM.
///
/// `builder()`'s 30 s `timeout` is a deadline on the WHOLE request, body
/// included — not on idleness. Any streamed response still being read at 30 s
/// is killed mid-body, and reqwest reports that as `error decoding response
/// body`, which reads like a protocol fault rather than the timeout it is. A
/// read-along page is minutes of audio arriving over minutes of wall clock, so
/// it hit that ceiling routinely.
///
/// Here the total deadline is off and `read_timeout` bounds IDLE time between
/// chunks instead: a stalled upstream still fails fast, a slow-but-progressing
/// one runs as long as it needs. Same pattern as the debrid/kobload streams.
static STREAMING_CLIENT: PerRuntime<Client> = PerRuntime::new(|| {
    builder()
        .user_agent("Kobbler/1.0")
        .timeout(Duration::MAX)
        .read_timeout(STREAM_IDLE_TIMEOUT)
        .build()
        .expect("Failed to create streaming HTTP client")
});

/// Get a clone of the shared client for streamed responses.
///
/// Use this whenever the response body is read incrementally
/// (`bytes_stream()`) and may outlive `new_client()`'s 30 s total deadline.
/// For request/response calls that buffer the whole body, use `new_client()`.
pub fn new_streaming_client() -> Client {
    STREAMING_CLIENT.get()
}

/// Default headers applied to all outbound HTTP clients.
fn default_headers() -> reqwest::header::HeaderMap {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert(
        reqwest::header::ACCEPT_LANGUAGE,
        "en-US,en;q=0.9".parse().unwrap(),
    );
    headers
}

/// Get a clone of the shared HTTP client.
///
/// All clones share the same connection pool, so this is both cheap and
/// efficient for connection reuse. Sets `Accept-Language: en-US,en;q=0.9`
/// and a 30s timeout.
pub fn new_client() -> Client {
    SHARED_CLIENT.get()
}

/// Get a pre-configured `ClientBuilder` with default headers and timeout.
///
/// Use this only when you need a separate client with different settings
/// (e.g., longer timeout for file downloads). The resulting client will have
/// its own connection pool.
pub fn builder() -> ClientBuilder {
    Client::builder()
        .default_headers(default_headers())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .tcp_keepalive(Duration::from_secs(60))
        .pool_max_idle_per_host(10)
}

//! Programmes a provider has kept: where they are, and whether they really play.

use std::time::Duration;

use kobbler_db::repositories::iptv_providers::{self, ProviderRow};
use kobbler_db::repositories::iptv_sources::SourceRow;
use sqlx::PgPool;
use time::OffsetDateTime;
use tracing::{info, warn};

/// Providers differ in which of these they answer. The first is the most common.
const FORMATS: [&str; 3] = [
    "{base}/timeshift/{user}/{pass}/{duration}/{date}/{stream_id}.ts",
    "{base}/timeshift/{user}/{pass}/{duration}/{stream_id}.ts",
    "{base}/streaming/timeshift.php?username={user}&password={pass}&stream={stream_id}&start={date}&duration={duration}",
];
const FORMAT_KEY: &str = "timeshift_format";
const PROBE_TIMEOUT: Duration = Duration::from_secs(10);

pub struct Slot {
    pub start: OffsetDateTime,
    pub minutes: u64,
}

impl Slot {
    pub fn new(start: OffsetDateTime, seconds: i64) -> Self {
        Self {
            start,
            minutes: seconds.unsigned_abs().div_ceil(60),
        }
    }
}

pub fn has_archive(source: &SourceRow) -> bool {
    source.metadata.get("tv_archive").and_then(|v| v.as_str()) == Some("1")
}

fn known_format(provider: &ProviderRow) -> Option<&str> {
    provider.account_info.get(FORMAT_KEY)?.as_str()
}

fn fill(format: &str, provider: &ProviderRow, stream_id: i64, slot: &Slot) -> String {
    let start = slot.start;
    let date = format!(
        "{}-{:02}-{:02}:{:02}-{:02}",
        start.year(),
        start.month() as u8,
        start.day(),
        start.hour(),
        start.minute(),
    );
    format
        .replace("{base}", provider.url.trim_end_matches('/'))
        .replace("{user}", &provider.username)
        .replace("{pass}", &provider.password)
        .replace("{duration}", &slot.minutes.to_string())
        .replace("{date}", &date)
        .replace("{stream_id}", &stream_id.to_string())
}

pub fn url(provider: &ProviderRow, stream_id: i64, slot: &Slot) -> String {
    fill(
        known_format(provider).unwrap_or(FORMATS[0]),
        provider,
        stream_id,
        slot,
    )
}

/// An address the provider answers with video. Its redirect to a server that then refuses is
/// not one, so this reads as far as the first bytes.
pub async fn playable_url(
    pool: &PgPool,
    http: &reqwest::Client,
    provider: &ProviderRow,
    stream_id: i64,
    slot: &Slot,
) -> Option<String> {
    let known = known_format(provider);
    let others = FORMATS.into_iter().filter(|f| Some(*f) != known);
    for format in known.into_iter().chain(others) {
        let url = fill(format, provider, stream_id, slot);
        if !plays(http, &url).await {
            continue;
        }
        if known != Some(format) {
            remember(pool, provider, format).await;
        }
        return Some(url);
    }
    None
}

async fn plays(http: &reqwest::Client, url: &str) -> bool {
    let asked = http
        .get(url)
        .header("Range", "bytes=0-1")
        .timeout(PROBE_TIMEOUT)
        .send()
        .await;
    let Ok(mut response) = asked else {
        return false;
    };
    let is_page = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.starts_with("text/") || v.contains("json"));
    response.status().is_success()
        && !is_page
        && matches!(response.chunk().await, Ok(Some(bytes)) if !bytes.is_empty())
}

async fn remember(pool: &PgPool, provider: &ProviderRow, format: &str) {
    match iptv_providers::set_account_info_key(pool, provider.id, FORMAT_KEY, format).await {
        Ok(()) => info!(provider = %provider.name, format, "found the provider's archive address"),
        Err(e) => {
            warn!(provider = %provider.name, error = %e, "could not save the archive address")
        }
    }
}

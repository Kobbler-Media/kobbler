//! How long a search waits for any one of the sources it asks.

use std::future::Future;
use std::time::Duration;

/// For someone watching a search page. Some sources sit on a request for a minute or more.
pub const WATCHED: Duration = Duration::from_secs(8);

pub(crate) struct Answer<T> {
    pub results: Vec<T>,
    pub cached: bool,
}

impl<T> Answer<T> {
    pub fn cached(results: Vec<T>) -> Self {
        Self {
            results,
            cached: true,
        }
    }

    pub fn fresh(results: Vec<T>) -> Self {
        Self {
            results,
            cached: false,
        }
    }
}

/// The source's answer, or nothing from it once `patience` runs out.
pub(crate) async fn within<T>(
    patience: Option<Duration>,
    source: &str,
    ask: impl Future<Output = Answer<T>>,
) -> Answer<T> {
    let Some(patience) = patience else {
        return ask.await;
    };
    tokio::time::timeout(patience, ask)
        .await
        .unwrap_or_else(|_| {
            tracing::warn!("Provider {source} gave no answer in {patience:?}, going on without it");
            Answer::fresh(Vec::new())
        })
}

/// Every answer in the order the sources were asked, and whether all of them were cached.
pub(crate) fn gather<T>(answers: Vec<Answer<T>>) -> (Vec<T>, bool) {
    let all_cached = answers.iter().all(|a| a.cached);
    let results = answers.into_iter().flat_map(|a| a.results).collect();
    (results, all_cached)
}

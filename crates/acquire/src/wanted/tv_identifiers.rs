/// Every id the show has goes out: Kobload searches each indexer by whichever it accepts.
pub fn tv_identifiers(identifiers: &serde_json::Value) -> nats_jobs::TvIdentifiers {
    let id = |key: &str| {
        identifiers
            .get(key)
            .and_then(|v| v.as_str())
            .map(String::from)
    };
    nats_jobs::TvIdentifiers {
        tmdb_id: id("tmdb_id"),
        tvdb_id: id("tvdb_id"),
        imdb_id: id("imdb_id"),
        tvmaze_id: id("tvmaze_id"),
    }
}

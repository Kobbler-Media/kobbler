//! TheDiscDB (thediscdb.com, data MIT-licensed) maps a disc's content hash to
//! what each title on it is. One query per disc, at scan time.

use super::classify::{KnownSource, KnownTitle};
use crate::repositories::disc_titles::TitleKind;
use serde::Deserialize;
use serde_json::json;

pub const ENDPOINT: &str = "https://thediscdb.com/graphql";

const QUERY: &str = "query($hash: String!) { mediaItems(where: {releases: {some: {discs: {some: {contentHash: {eq: $hash}}}}}}) { nodes { releases { discs { contentHash titles { sourceFile segmentMap itemType description } } } } } }";

#[derive(Deserialize)]
struct Response {
    data: Option<Data>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    media_items: Nodes,
}

#[derive(Deserialize)]
struct Nodes {
    nodes: Vec<MediaItem>,
}

#[derive(Deserialize)]
struct MediaItem {
    releases: Vec<Release>,
}

#[derive(Deserialize)]
struct Release {
    discs: Vec<Disc>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Disc {
    content_hash: Option<String>,
    titles: Vec<Title>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Title {
    source_file: Option<String>,
    segment_map: Option<String>,
    item_type: Option<String>,
    description: Option<String>,
}

/// Empty when TheDiscDB does not know the disc.
pub async fn lookup(
    client: &reqwest::Client,
    endpoint: &str,
    content_hash: &str,
) -> Result<Vec<KnownTitle>, reqwest::Error> {
    let response: Response = client
        .post(endpoint)
        .json(&json!({ "query": QUERY, "variables": { "hash": content_hash } }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let titles = response
        .data
        .into_iter()
        .flat_map(|d| d.media_items.nodes)
        .flat_map(|m| m.releases)
        .flat_map(|r| r.discs)
        .filter(|d| {
            d.content_hash
                .as_deref()
                .is_some_and(|h| h.eq_ignore_ascii_case(content_hash))
        })
        .flat_map(|d| d.titles)
        .filter_map(known_title)
        .collect();
    Ok(titles)
}

fn known_title(t: Title) -> Option<KnownTitle> {
    let kind = match t.item_type.as_deref()? {
        "MainMovie" => TitleKind::Main,
        "DeletedScene" => TitleKind::DeletedScene,
        "Trailer" => TitleKind::Trailer,
        "" => return None,
        _ => TitleKind::Extra,
    };
    let source_file = t.source_file?;
    let source = match source_file.rsplit_once('.') {
        Some((n, ext)) if ext.eq_ignore_ascii_case("mpls") => {
            KnownSource::Playlist(n.parse().ok()?)
        }
        _ => KnownSource::Clips(
            t.segment_map?
                .split(',')
                .map(|c| c.trim().parse::<u32>().ok().map(|n| format!("{n:05}")))
                .collect::<Option<_>>()?,
        ),
    };
    let name = t.description.filter(|d| !d.trim().is_empty());
    Some(KnownTitle { source, kind, name })
}

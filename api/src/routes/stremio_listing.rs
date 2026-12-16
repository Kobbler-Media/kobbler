//! A Stremio listing in the shape Torrentio made familiar: the picture and what playing it
//! takes in the name, the release and where it was found below.

use std::collections::HashSet;

use nats_jobs::{StreamEpisode, StreamGroup, StreamOption, StreamPlayback};
use serde::Serialize;
use serde_json::Value;

use crate::routes::admin::stream_prewarm::warmable;
use crate::routes::stremio::resolution;

/// Stremio fetches the next episode's listing as an episode starts and autoplays the first
/// stream there in the playing stream's group, so one group makes that the listing's lead,
/// which is what `stremio_next` warms.
const BINGE_GROUP: &str = "kobbler";

#[derive(Serialize)]
pub(super) struct StremioStreamResponse {
    pub streams: Vec<StremioStream>,
}

#[derive(Serialize)]
pub(super) struct StremioStream {
    name: String,
    title: String,
    url: String,
    #[serde(rename = "behaviorHints")]
    behavior_hints: BehaviorHints,
}

#[derive(Serialize)]
struct BehaviorHints {
    #[serde(rename = "bingeGroup")]
    binge_group: String,
    /// Stremio's subtitle addons match on these.
    #[serde(skip_serializing_if = "Option::is_none")]
    filename: Option<String>,
    #[serde(rename = "videoSize", skip_serializing_if = "Option::is_none")]
    video_size: Option<i64>,
}

pub(super) struct Listing<'a> {
    pub base_url: &'a str,
    pub api_key: &'a str,
    pub media_type: &'a str,
    pub id: &'a str,
    pub episode: Option<StreamEpisode>,
    pub on_disk: Option<&'a str>,
    pub warm: Option<&'a str>,
}

/// One stream per release: the repeats are other uploads of it, left to the play's
/// fallbacks. Indexers write the same name with dots or spaces.
pub(super) fn streams(options: &[StreamOption], listing: &Listing) -> Vec<StremioStream> {
    let mut seen = HashSet::new();
    options
        .iter()
        .filter(|o| {
            seen.insert(
                o.release_title
                    .chars()
                    .filter(char::is_ascii_alphanumeric)
                    .collect::<String>()
                    .to_lowercase(),
            )
        })
        .map(|o| stream(o, listing))
        .collect()
}

fn stream(opt: &StreamOption, listing: &Listing) -> StremioStream {
    let file = file_of(opt, listing.episode).map(|f| (basename(&f.path), f.size));
    let shown_file = file
        .map(|(name, _)| name)
        .filter(|name| !name.starts_with(opt.release_title.as_str()));
    let title = [
        Some(opt.release_title.clone()),
        shown_file.map(String::from),
        Some(stats(opt)),
        languages(opt),
    ];
    StremioStream {
        name: match status(opt, listing) {
            Some(status) => format!("Kobbler {status}\n{}", picture(opt)),
            None => format!("Kobbler\n{}", picture(opt)),
        },
        title: title.into_iter().flatten().collect::<Vec<_>>().join("\n"),
        // type/id let play() search again when what it knew of this listing is gone.
        url: format!(
            "{}/stremio/{}/play/{}?type={}&id={}",
            listing.base_url, listing.api_key, opt.id, listing.media_type, listing.id
        ),
        behavior_hints: BehaviorHints {
            binge_group: BINGE_GROUP.to_string(),
            filename: file.map(|(name, _)| name.to_string()),
            video_size: file.map(|(_, size)| size),
        },
    }
}

fn basename(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

/// One glyph for what playing it takes; nothing when it streams as any release would.
fn status(opt: &StreamOption, listing: &Listing) -> Option<&'static str> {
    let id = Some(opt.id.as_str());
    if listing.on_disk == id {
        Some("📀")
    } else if listing.warm == id {
        Some("⚡")
    } else if !warmable(opt) {
        Some("⏳")
    } else {
        None
    }
}

fn flagged(opt: &StreamOption, key: &str) -> bool {
    opt.quality
        .as_ref()
        .and_then(|q| q.get(key))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn picture(opt: &StreamOption) -> String {
    let resolution = match resolution(opt) {
        "2160p" => "4K",
        "4320p" => "8K",
        other => other,
    };
    let mut ranges = Vec::new();
    if flagged(opt, "is_dolby_vision") {
        ranges.push("DV");
    }
    if let Some((_, hdr)) = [
        ("is_hdr10plus", "HDR10+"),
        ("is_hdr10", "HDR10"),
        ("is_hdr", "HDR"),
        ("is_hlg", "HLG"),
    ]
    .into_iter()
    .find(|(key, _)| flagged(opt, key))
    {
        ranges.push(hdr);
    }
    if ranges.is_empty() {
        resolution.to_string()
    } else {
        format!("{resolution} {}", ranges.join(" | "))
    }
}

/// Torrentio's line: size and where the release was found, then what this viewer knows of it.
fn stats(opt: &StreamOption) -> String {
    let mut parts = vec![size(opt.size)];
    let indexer = opt.indexer.trim_start_matches("hash_index:");
    if !indexer.is_empty() {
        parts.push(format!("\u{2699}\u{FE0F} {indexer}"));
    }
    if opt.group == Some(StreamGroup::Played) {
        parts.push("⭐ Played".to_string());
    }
    if opt.reported_bad || opt.playback == Some(StreamPlayback::Failed) {
        parts.push("⚠️ Failed".to_string());
    }
    parts.retain(|p| !p.is_empty());
    parts.join(" ")
}

/// English-only is the norm, so only a release with another language says so.
fn languages(opt: &StreamOption) -> Option<String> {
    opt.audio_languages.iter().any(|l| l != "en").then(|| {
        opt.audio_languages
            .iter()
            .map(|l| flag(l))
            .collect::<Vec<_>>()
            .join(" / ")
    })
}

fn size(bytes: i64) -> String {
    const MB: f64 = 1024.0 * 1024.0;
    let mb = bytes as f64 / MB;
    if mb >= 1024.0 {
        format!("💾 {:.1} GB", mb / 1024.0)
    } else if mb >= 1.0 {
        format!("💾 {} MB", mb.round())
    } else {
        String::new()
    }
}

/// The file of the pack a play of the episode gets.
fn file_of(opt: &StreamOption, episode: Option<StreamEpisode>) -> Option<&nats_jobs::StreamFile> {
    if let [only] = opt.files.as_slice() {
        return Some(only);
    }
    let e = episode?;
    let tag = format!("s{:02}e{:02}", e.season, e.episode);
    opt.files
        .iter()
        .find(|f| f.path.to_lowercase().contains(&tag))
}

fn flag(language: &str) -> String {
    match language {
        "en" => "🇬🇧",
        "it" => "🇮🇹",
        "fr" => "🇫🇷",
        "de" => "🇩🇪",
        "es" => "🇪🇸",
        "pt" => "🇵🇹",
        "ru" => "🇷🇺",
        "ja" => "🇯🇵",
        "ko" => "🇰🇷",
        "zh" => "🇨🇳",
        "hi" => "🇮🇳",
        "nl" => "🇳🇱",
        "sv" => "🇸🇪",
        "no" | "nb" => "🇳🇴",
        "da" => "🇩🇰",
        "fi" => "🇫🇮",
        "pl" => "🇵🇱",
        "tr" => "🇹🇷",
        "ar" => "🇸🇦",
        "he" => "🇮🇱",
        "cs" => "🇨🇿",
        "hu" => "🇭🇺",
        "el" => "🇬🇷",
        "th" => "🇹🇭",
        "uk" => "🇺🇦",
        "vi" => "🇻🇳",
        "id" => "🇮🇩",
        "ro" => "🇷🇴",
        other => return other.to_uppercase(),
    }
    .to_string()
}

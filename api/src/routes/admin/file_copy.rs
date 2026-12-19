//! Which copy of a title a file is: the release it was downloaded as, its quality and size.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

use kobbler_db::repositories;
use kobbler_db::repositories::tv_episode_file_summaries;

/// Imports record the release under this key for every kind of file, books included.
pub fn release_title(source_metadata: Option<&Value>) -> Option<String> {
    source_metadata?
        .get("release_title")?
        .as_str()
        .map(str::to_owned)
}

/// Quality is stored as kobload's parse ({ resolution, source, codec }) or, for
/// older rows, a plain label.
pub fn flatten_quality(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(s) => Some(s.clone()),
        Value::Object(obj) => {
            let parts: Vec<&str> = ["resolution", "source", "codec"]
                .iter()
                .filter_map(|key| obj.get(*key).and_then(|v| v.as_str()))
                .collect();
            (!parts.is_empty()).then(|| parts.join(" "))
        }
        v => Some(v.to_string()),
    }
}

#[derive(Debug, Serialize)]
pub struct EpisodeFileSummary {
    pub file_size: Option<i64>,
    pub quality: Option<String>,
    pub release_title: Option<String>,
    pub file_name: String,
}

pub async fn episode_file_summaries(
    pool: &PgPool,
    episode_ids: &[Uuid],
) -> repositories::Result<HashMap<Uuid, EpisodeFileSummary>> {
    let rows = tv_episode_file_summaries::newest_on_disk(pool, episode_ids).await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let file_name = std::path::Path::new(&r.file_path)
                .file_name()
                .map_or_else(|| r.file_path.clone(), |n| n.to_string_lossy().into_owned());
            let summary = EpisodeFileSummary {
                file_size: r.file_size,
                quality: flatten_quality(r.quality.as_ref()),
                release_title: r.release_title,
                file_name,
            };
            (r.episode_id, summary)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn release_title_reads_the_shared_key() {
        let cases = [
            (
                Some(json!({ "release_title": "Blah.S01E02.720p.CAKES" })),
                Some("Blah.S01E02.720p.CAKES"),
            ),
            (Some(json!({ "download_id": "x" })), None),
            (Some(json!({ "release_title": 3 })), None),
            (None, None),
        ];
        for (meta, want) in cases {
            assert_eq!(release_title(meta.as_ref()).as_deref(), want, "{meta:?}");
        }
    }

    #[test]
    fn quality_flattens_to_a_label() {
        let cases = [
            (Some(json!("720p")), Some("720p")),
            (
                Some(json!({ "resolution": "480p", "source": "HDTV" })),
                Some("480p HDTV"),
            ),
            (Some(json!({})), None),
            (None, None),
        ];
        for (q, want) in cases {
            assert_eq!(flatten_quality(q.as_ref()).as_deref(), want, "{q:?}");
        }
    }
}

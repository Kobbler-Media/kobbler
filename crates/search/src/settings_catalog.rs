//! The settings catalogue, flattened into search documents. web-v2 renders the
//! same file (its settings pages import it), so a setting's label, help and
//! place are written once.

use std::sync::LazyLock;

use serde::Deserialize;

use crate::search::SettingDocument;

static RAW: &str = include_str!("../../../api/settings/catalog.json");

#[derive(Deserialize)]
struct Catalog {
    groups: Vec<Group>,
}

#[derive(Deserialize)]
struct Group {
    id: String,
    label: String,
    help: String,
    path: String,
    admin_only: bool,
    #[serde(default)]
    aliases: Vec<String>,
    sections: Vec<Section>,
}

#[derive(Deserialize)]
struct Section {
    id: String,
    title: String,
    help: String,
    #[serde(default)]
    aliases: Vec<String>,
    #[serde(default)]
    advanced: bool,
    #[serde(default)]
    fields: Vec<Field>,
}

#[derive(Deserialize)]
struct Field {
    key: String,
    label: String,
    help: String,
    #[serde(default)]
    advanced: bool,
    #[serde(default)]
    aliases: Vec<String>,
}

static DOCUMENTS: LazyLock<Vec<SettingDocument>> = LazyLock::new(|| {
    let catalog: Catalog = serde_json::from_str(RAW).expect("settings catalog.json is valid");
    let mut docs = Vec::new();
    for g in catalog.groups {
        docs.push(SettingDocument {
            id: g.id.clone(),
            kind: "group".into(),
            key: None,
            label: g.label.clone(),
            help: g.help.clone(),
            group_label: g.label.clone(),
            section_title: None,
            path: g.path.clone(),
            admin_only: g.admin_only,
            advanced: false,
            aliases: g.aliases.clone(),
        });
        for s in g.sections {
            docs.push(SettingDocument {
                id: format!("{}-{}", g.id, s.id),
                kind: "section".into(),
                key: None,
                label: s.title.clone(),
                help: s.help.clone(),
                group_label: g.label.clone(),
                section_title: Some(s.title.clone()),
                path: format!("{}?find={}", g.path, s.id),
                admin_only: g.admin_only,
                advanced: s.advanced,
                aliases: s.aliases.clone(),
            });
            for f in s.fields {
                docs.push(SettingDocument {
                    id: format!("{}-{}-{}", g.id, s.id, f.key),
                    kind: "field".into(),
                    path: format!("{}?find={}", g.path, f.key),
                    key: Some(f.key),
                    label: f.label,
                    help: f.help,
                    group_label: g.label.clone(),
                    section_title: Some(s.title.clone()),
                    admin_only: g.admin_only,
                    advanced: s.advanced || f.advanced,
                    aliases: f.aliases,
                });
            }
        }
    }
    docs
});

pub fn documents() -> &'static [SettingDocument] {
    &DOCUMENTS
}

/// Used when Meilisearch is not configured or not answering: whole-word-prefix
/// matches only, so it finds "transcode" but not "trnscode".
pub fn fallback_search(query: &str, include_admin: bool, limit: usize) -> Vec<SettingDocument> {
    let words: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();
    let mut scored: Vec<(usize, &SettingDocument)> = documents()
        .iter()
        .filter(|d| include_admin || !d.admin_only)
        .filter_map(|d| {
            let label = d.label.to_lowercase();
            let rest = format!(
                "{} {} {}",
                d.aliases.join(" "),
                d.help,
                d.key.as_deref().unwrap_or("")
            )
            .to_lowercase();
            let mut score = 0;
            for w in &words {
                if label.contains(w.as_str()) {
                    score += 2;
                } else if rest.contains(w.as_str()) {
                    score += 1;
                } else {
                    return None;
                }
            }
            Some((score, d))
        })
        .collect();
    scored.sort_by_key(|s| std::cmp::Reverse(s.0));
    scored
        .into_iter()
        .take(limit)
        .map(|(_, d)| d.clone())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_unique_and_meilisearch_safe() {
        let mut seen = std::collections::HashSet::new();
        for d in documents() {
            assert!(seen.insert(d.id.as_str()), "duplicate id {}", d.id);
            assert!(
                d.id.chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'),
                "{}",
                d.id
            );
        }
    }

    #[test]
    fn fallback_hides_admin_settings_from_members() {
        assert!(
            fallback_search("transcode", true, 50)
                .iter()
                .any(|d| d.admin_only)
        );
        assert!(
            fallback_search("transcode", false, 50)
                .iter()
                .all(|d| !d.admin_only)
        );
        assert!(
            fallback_search("password", false, 50)
                .iter()
                .any(|d| d.path == "/profile?find=security")
        );
    }
}

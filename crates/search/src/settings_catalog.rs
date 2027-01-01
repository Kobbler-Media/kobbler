//! The settings catalogue, flattened into search documents. The web UI renders the
//! same file (its settings pages import it), so a setting's label, help and
//! place are written once.

use std::collections::HashMap;
use std::sync::LazyLock;

use serde::Deserialize;

use crate::search::SettingDocument;
use kobbler_core::sections::SectionSet;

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
    #[serde(default)]
    needs: Needs,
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
    needs: Needs,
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
    #[serde(default)]
    needs: Needs,
}

/// The parts of kobbler an entry is about: it shows when any of them is on, or always when
/// there are none.
type Needs = Option<Vec<kobbler_core::sections::Section>>;

static CATALOG: LazyLock<Catalog> =
    LazyLock::new(|| serde_json::from_str(RAW).expect("settings catalog.json is valid"));

/// By document id, the sets that must each have something on for the entry to show.
static NEEDS: LazyLock<HashMap<String, Vec<SectionSet>>> = LazyLock::new(|| {
    let set = |needs: &Needs| needs.iter().map(|n| SectionSet::of(n)).collect::<Vec<_>>();
    let mut by_id = HashMap::new();
    for g in &CATALOG.groups {
        let group = set(&g.needs);
        for s in &g.sections {
            let section = [group.clone(), set(&s.needs)].concat();
            for f in &s.fields {
                let field = [section.clone(), set(&f.needs)].concat();
                by_id.insert(format!("{}-{}-{}", g.id, s.id, f.key), field);
            }
            by_id.insert(format!("{}-{}", g.id, s.id), section);
        }
        // A group with nothing left in it goes too.
        let every_section: Option<Vec<_>> = g.sections.iter().map(|s| s.needs.clone()).collect();
        let any_section = every_section.map(|all| all.into_iter().flatten().collect());
        by_id.insert(
            g.id.clone(),
            [group, any_section.into_iter().collect()].concat(),
        );
    }
    by_id
});

/// Whether an entry has anything to do on a server with these sections on.
pub fn applies(document_id: &str, on: SectionSet) -> bool {
    NEEDS
        .get(document_id)
        .is_none_or(|needs| needs.iter().all(|n| n.meets(on)))
}

static DOCUMENTS: LazyLock<Vec<SettingDocument>> = LazyLock::new(|| {
    let mut docs = Vec::new();
    for g in &CATALOG.groups {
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
        for s in &g.sections {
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
            for f in &s.fields {
                docs.push(SettingDocument {
                    id: format!("{}-{}-{}", g.id, s.id, f.key),
                    kind: "field".into(),
                    path: format!("{}?find={}", g.path, f.key),
                    key: Some(f.key.clone()),
                    label: f.label.clone(),
                    help: f.help.clone(),
                    group_label: g.label.clone(),
                    section_title: Some(s.title.clone()),
                    admin_only: g.admin_only,
                    advanced: s.advanced || f.advanced,
                    aliases: f.aliases.clone(),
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
pub fn fallback_search(
    query: &str,
    include_admin: bool,
    on: SectionSet,
    limit: usize,
) -> Vec<SettingDocument> {
    let words: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();
    let mut scored: Vec<(usize, &SettingDocument)> = documents()
        .iter()
        .filter(|d| (include_admin || !d.admin_only) && applies(&d.id, on))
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
    fn the_discover_language_offers_what_lists_do() {
        let raw: serde_json::Value = serde_json::from_str(RAW).unwrap();
        let field = raw["groups"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|g| g["sections"].as_array().unwrap())
            .flat_map(|s| s["fields"].as_array().into_iter().flatten())
            .find(|f| f["key"] == "discover_language")
            .unwrap();
        let offered: Vec<_> = field["options"]
            .as_array()
            .unwrap()
            .iter()
            .map(|o| (o["value"].as_str().unwrap(), o["label"].as_str().unwrap()))
            .collect();
        let any = (kobbler_core::runtime_config::ANY_LANGUAGE, "Any language");
        assert_eq!(offered, [crate::browse_choices::LANGUAGES, &[any]].concat());
    }

    #[test]
    fn fallback_hides_admin_settings_from_members() {
        assert!(
            fallback_search("transcode", true, SectionSet::ALL, 50)
                .iter()
                .any(|d| d.admin_only)
        );
        assert!(
            fallback_search("transcode", false, SectionSet::ALL, 50)
                .iter()
                .all(|d| !d.admin_only)
        );
        assert!(
            fallback_search("password", false, SectionSet::ALL, 50)
                .iter()
                .any(|d| d.path == "/profile?find=security")
        );
    }

    #[test]
    fn an_entry_goes_with_the_sections_it_is_about() {
        use kobbler_core::sections::Section::*;
        let off = |sections: &[_]| SectionSet::ALL.without(SectionSet::of(sections));
        for (id, on, shown) in [
            ("devices", off(&[Books]), false),
            ("devices-kobo-kobo_mode", off(&[Books]), false),
            ("livetv", off(&[Iptv]), true),
            ("livetv-iptv", off(&[Iptv]), false),
            ("livetv-livetvWeb", off(&[Livetv, Iptv]), false),
            ("audio", off(&[Books]), true),
            ("audio", off(&[Books, Audiobooks, Movies, Tv]), false),
            (
                "library-analysis-skip_detect_mode",
                off(&[Movies, Tv, Sports]),
                false,
            ),
            ("library-analysis", SectionSet::NONE, true),
            ("server", SectionSet::NONE, true),
        ] {
            assert!(documents().iter().any(|d| d.id == id), "{id} is an entry");
            assert_eq!(applies(id, on), shown, "{id}");
        }
        assert!(
            fallback_search("kobo", true, off(&[Books]), 50)
                .iter()
                .all(|d| !d.id.starts_with("devices"))
        );
    }
}

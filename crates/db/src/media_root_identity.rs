//! A media root file's match can name its title on several providers at once:
//! the candidate's own provider id plus any extra `identifiers` the person
//! linked when they identified it.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Map, Value, json};

/// Provider ids (`tmdb_id`, `tvdb_id`, ...) and the book-wide ISBN and ASIN.
pub fn is_identifier_key(k: &str) -> bool {
    if k == "isbn" || k == "asin" {
        return true;
    }
    k.strip_suffix("_id")
        .is_some_and(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_lowercase() || c == '_'))
}

/// Everything a candidate identifies its title by.
pub fn candidate_identifiers(
    candidate: &Value,
    provider: &str,
    provider_id: &str,
) -> Map<String, Value> {
    let mut ids: Map<String, Value> = candidate["identifiers"]
        .as_object()
        .map(|o| {
            o.iter()
                .filter(|(k, v)| is_identifier_key(k) && v.as_str().is_some_and(|s| !s.is_empty()))
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect()
        })
        .unwrap_or_default();
    if !provider.is_empty() && !provider_id.is_empty() {
        ids.insert(
            format!("{provider}_id"),
            Value::String(provider_id.to_string()),
        );
    }
    ids
}

/// The id that finds the title in the library. A TMDB id is unique per title,
/// so it wins when the details came from another source: matching on that
/// source's id would add a second copy of a title the library already has.
pub fn upsert_key<'a>(
    provider: &'a str,
    provider_id: &'a str,
    ids: &'a Map<String, Value>,
) -> (&'a str, &'a str) {
    match ids.get("tmdb_id").and_then(Value::as_str) {
        Some(tmdb) if provider != "tmdb" => ("tmdb", tmdb),
        _ => (provider, provider_id),
    }
}

/// What a person can add to a candidate they picked by hand.
#[derive(Debug, Default, Deserialize)]
pub struct CandidateExtras {
    #[serde(default)]
    pub identifiers: BTreeMap<String, String>,
    #[serde(default)]
    pub authors: Vec<String>,
    pub poster_url: Option<String>,
    pub cover_url: Option<String>,
}

impl CandidateExtras {
    pub fn validate(&self) -> Result<(), String> {
        match self.identifiers.keys().find(|k| !is_identifier_key(k)) {
            Some(k) => Err(format!("'{k}' is not a provider identifier")),
            None => Ok(()),
        }
    }

    pub fn apply(&self, candidate: &mut Value) {
        let Some(obj) = candidate.as_object_mut() else {
            return;
        };
        if !self.identifiers.is_empty() {
            let ids = obj.entry("identifiers").or_insert_with(|| json!({}));
            if let Some(ids) = ids.as_object_mut() {
                for (k, v) in &self.identifiers {
                    ids.insert(k.clone(), json!(v));
                }
            }
        }
        if !self.authors.is_empty() {
            obj.insert("authors".into(), json!(self.authors));
        }
        for (k, v) in [
            ("poster_url", &self.poster_url),
            ("cover_url", &self.cover_url),
        ] {
            if let Some(v) = v.as_ref().filter(|v| !v.is_empty()) {
                obj.insert(k.into(), json!(v));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifier_keys() {
        for (k, ok) in [
            ("tmdb_id", true),
            ("google_books_id", true),
            ("isbn", true),
            ("asin", true),
            ("_id", false),
            ("title", false),
            ("Tmdb_id", false),
            ("id", false),
        ] {
            assert_eq!(is_identifier_key(k), ok, "{k}");
        }
    }

    #[test]
    fn candidate_ids_merge_extras_with_the_candidates_own() {
        let c = json!({"identifiers": {"imdb_id": "tt1", "title": "x", "tvdb_id": ""}});
        let ids = candidate_identifiers(&c, "tmdb", "603");
        assert_eq!(
            Value::Object(ids),
            json!({"imdb_id": "tt1", "tmdb_id": "603"})
        );
    }

    #[test]
    fn tmdb_id_keys_the_upsert_when_details_come_from_elsewhere() {
        let ids = candidate_identifiers(
            &json!({"identifiers": {"tmdb_id": "949"}}),
            "omdb",
            "tt0113277",
        );
        assert_eq!(upsert_key("omdb", "tt0113277", &ids), ("tmdb", "949"));
        let own = candidate_identifiers(&json!({}), "tvdb", "1");
        assert_eq!(upsert_key("tvdb", "1", &own), ("tvdb", "1"));
    }

    #[test]
    fn extras_apply_onto_a_candidate() {
        let extras = CandidateExtras {
            identifiers: [("imdb_id".to_string(), "tt1".to_string())].into(),
            authors: vec!["Andy Weir".into()],
            poster_url: Some(String::new()),
            cover_url: Some("c.jpg".into()),
        };
        let mut c = json!({"title": "X", "identifiers": {"tmdb_id": "1"}});
        extras.apply(&mut c);
        assert_eq!(c["identifiers"], json!({"tmdb_id": "1", "imdb_id": "tt1"}));
        assert_eq!(c["authors"], json!(["Andy Weir"]));
        assert_eq!(c["cover_url"], "c.jpg");
        assert!(c.get("poster_url").is_none());
    }

    #[test]
    fn extras_reject_non_identifier_keys() {
        let bad = CandidateExtras {
            identifiers: [("title".to_string(), "x".to_string())].into(),
            ..Default::default()
        };
        assert!(bad.validate().is_err());
        assert!(CandidateExtras::default().validate().is_ok());
    }
}

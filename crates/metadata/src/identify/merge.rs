//! Folds provider search hits into one result per title: hits that share any
//! provider id, or that agree on kind, title and year, are the same title.

use std::collections::BTreeMap;

use serde::Serialize;
use uuid::Uuid;

use super::Domain;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Movie,
    Tv,
    Book,
    Audiobook,
    League,
}

impl Kind {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "movie" => Some(Self::Movie),
            "tv" => Some(Self::Tv),
            "book" => Some(Self::Book),
            "audiobook" => Some(Self::Audiobook),
            "league" => Some(Self::League),
            _ => None,
        }
    }

    pub fn domain(self) -> Domain {
        match self {
            Self::Movie | Self::Tv => Domain::Video,
            Self::Book | Self::Audiobook => Domain::Books,
            Self::League => Domain::Sports,
        }
    }
}

/// One provider's search hit, flattened from movie, show and book results.
#[derive(Debug, Clone, Default)]
pub struct Hit {
    pub kind: Option<Kind>,
    pub provider: String,
    pub provider_id: String,
    pub title: String,
    pub year: Option<i32>,
    pub description: Option<String>,
    pub art: Option<String>,
    pub byline: Option<String>,
    pub authors: Vec<String>,
    pub narrator: Option<String>,
    pub duration_seconds: Option<u64>,
    pub page_count: Option<u32>,
    pub identifiers: BTreeMap<String, String>,
    /// Position in its provider's own ranking.
    pub rank: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Source {
    pub provider: String,
    pub provider_id: String,
    pub title: String,
    pub year: Option<i32>,
    pub description: Option<String>,
    pub art: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Merged {
    pub kind: Kind,
    pub title: String,
    pub year: Option<i32>,
    pub description: Option<String>,
    pub art: Option<String>,
    pub byline: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub authors: Vec<String>,
    pub narrator: Option<String>,
    pub duration_seconds: Option<u64>,
    pub page_count: Option<u32>,
    pub identifiers: BTreeMap<String, String>,
    pub sources: Vec<Source>,
    /// Another result has the same title: maybe the same thing listed apart.
    pub related: bool,
    pub library_id: Option<Uuid>,
    #[serde(skip)]
    rank: usize,
}

pub fn normalize_title(t: &str) -> String {
    let lower = t.to_lowercase();
    let words: Vec<&str> = lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    let words = match words.first() {
        Some(&"the") | Some(&"a") | Some(&"an") if words.len() > 1 => &words[1..],
        _ => &words[..],
    };
    words.join(" ")
}

fn years_agree(a: Option<i32>, b: Option<i32>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => (a - b).abs() <= 1,
        _ => true,
    }
}

fn same_title(m: &Merged, h: &Hit, kind: Kind) -> bool {
    if m.kind != kind {
        return false;
    }
    if h.identifiers
        .iter()
        .any(|(k, v)| m.identifiers.get(k) == Some(v))
    {
        return true;
    }
    // One provider never lists the same title twice, so its own hits stay apart.
    !m.sources.iter().any(|s| s.provider == h.provider)
        && normalize_title(&m.title) == normalize_title(&h.title)
        && years_agree(m.year, h.year)
}

/// Hits come in provider priority order; the first provider to list a title
/// supplies its default details.
pub fn merge(hits: Vec<Hit>) -> Vec<Merged> {
    let mut out: Vec<Merged> = Vec::new();
    for h in hits {
        let Some(kind) = h.kind else { continue };
        let source = Source {
            provider: h.provider.clone(),
            provider_id: h.provider_id.clone(),
            title: h.title.clone(),
            year: h.year,
            description: h.description.clone(),
            art: h.art.clone(),
        };
        if let Some(m) = out.iter_mut().find(|m| same_title(m, &h, kind)) {
            for (k, v) in h.identifiers {
                m.identifiers.entry(k).or_insert(v);
            }
            m.year = m.year.or(h.year);
            m.description = m.description.take().or(h.description);
            m.art = m.art.take().or(h.art);
            m.byline = m.byline.take().or(h.byline);
            if m.authors.is_empty() {
                m.authors = h.authors;
            }
            m.narrator = m.narrator.take().or(h.narrator);
            m.duration_seconds = m.duration_seconds.or(h.duration_seconds);
            m.page_count = m.page_count.or(h.page_count);
            m.rank = m.rank.min(h.rank);
            m.sources.push(source);
            continue;
        }
        out.push(Merged {
            kind,
            title: h.title,
            year: h.year,
            description: h.description,
            art: h.art,
            byline: h.byline,
            authors: h.authors,
            narrator: h.narrator,
            duration_seconds: h.duration_seconds,
            page_count: h.page_count,
            identifiers: h.identifiers,
            sources: vec![source],
            related: false,
            library_id: None,
            rank: h.rank,
        });
    }
    let titles: Vec<String> = out.iter().map(|m| normalize_title(&m.title)).collect();
    for i in 0..out.len() {
        out[i].related = titles
            .iter()
            .enumerate()
            .any(|(j, t)| j != i && *t == titles[i]);
    }
    out.sort_by_key(|m| m.rank);
    out
}

pub struct Filter {
    pub kind: Option<Kind>,
    pub year: Option<i32>,
}

impl Filter {
    pub fn keeps(&self, m: &Merged) -> bool {
        self.kind.is_none_or(|k| k == m.kind)
            && self
                .year
                .is_none_or(|y| m.year.is_some_and(|my| (my - y).abs() <= 1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hit(
        kind: Kind,
        provider: &str,
        id: &str,
        title: &str,
        year: Option<i32>,
        ids: &[(&str, &str)],
    ) -> Hit {
        Hit {
            kind: Some(kind),
            provider: provider.into(),
            provider_id: id.into(),
            title: title.into(),
            year,
            identifiers: ids
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect(),
            ..Default::default()
        }
    }

    #[test]
    fn titles_normalize_case_punctuation_and_articles() {
        let cases = [
            ("The Bear", "bear"),
            ("Dune: Part Two", "dune part two"),
            ("Guards! Guards!", "guards guards"),
            ("The", "the"),
            ("A Quiet Place", "quiet place"),
        ];
        for (input, want) in cases {
            assert_eq!(normalize_title(input), want, "{input}");
        }
    }

    #[test]
    fn shared_id_merges_even_when_titles_differ() {
        let out = merge(vec![
            hit(
                Kind::Tv,
                "tmdb",
                "1",
                "Severance",
                Some(2022),
                &[("imdb_id", "tt1")],
            ),
            hit(
                Kind::Tv,
                "tvdb",
                "2",
                "Severance (2022)",
                Some(2022),
                &[("imdb_id", "tt1")],
            ),
        ]);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].sources.len(), 2);
        assert_eq!(out[0].title, "Severance", "first provider names it");
    }

    #[test]
    fn title_and_year_merge_across_providers_only() {
        let table = [
            // (a year, b provider, b year, b kind, merged?)
            (Some(2006), "tvdb", Some(2006), Kind::Movie, true),
            (Some(2006), "tvdb", Some(2007), Kind::Movie, true),
            (Some(2006), "tvdb", Some(2009), Kind::Movie, false),
            (Some(2006), "tvdb", None, Kind::Movie, true),
            (Some(2006), "tmdb", Some(2006), Kind::Movie, false),
            (Some(2006), "tvdb", Some(2006), Kind::Tv, false),
        ];
        for (ay, bp, by, bk, merged) in table {
            let out = merge(vec![
                hit(Kind::Movie, "tmdb", "1", "Severance", ay, &[]),
                hit(bk, bp, "2", "severance", by, &[]),
            ]);
            assert_eq!(out.len() == 1, merged, "{bp} {by:?} {bk:?}");
        }
    }

    #[test]
    fn same_title_results_kept_apart_are_marked_related() {
        let out = merge(vec![
            hit(
                Kind::Book,
                "hardcover",
                "1",
                "Project Hail Mary",
                Some(2021),
                &[],
            ),
            hit(
                Kind::Audiobook,
                "audnexus",
                "2",
                "Project Hail Mary",
                Some(2021),
                &[],
            ),
            hit(Kind::Book, "hardcover", "3", "The Martian", Some(2014), &[]),
        ]);
        let related: Vec<bool> = out.iter().map(|m| m.related).collect();
        assert_eq!(related, vec![true, true, false]);
    }

    #[test]
    fn identifiers_union_and_details_fill_gaps() {
        let mut a = hit(
            Kind::Movie,
            "tmdb",
            "603",
            "The Matrix",
            Some(1999),
            &[("tmdb_id", "603")],
        );
        a.art = None;
        let mut b = hit(
            Kind::Movie,
            "omdb",
            "tt0133093",
            "The Matrix",
            Some(1999),
            &[("imdb_id", "tt0133093")],
        );
        b.art = Some("poster.jpg".into());
        let out = merge(vec![a, b]);
        assert_eq!(out[0].identifiers.len(), 2);
        assert_eq!(out[0].art.as_deref(), Some("poster.jpg"));
    }

    #[test]
    fn best_rank_orders_results() {
        let mut movie = hit(Kind::Movie, "tmdb", "1", "Alpha", None, &[]);
        movie.rank = 3;
        let mut show = hit(Kind::Tv, "tmdb", "2", "Beta", None, &[]);
        show.rank = 0;
        let out = merge(vec![movie, show]);
        assert_eq!(out[0].title, "Beta");
    }

    #[test]
    fn filter_by_kind_and_year() {
        let out = merge(vec![
            hit(Kind::Movie, "tmdb", "1", "Severance", Some(2006), &[]),
            hit(Kind::Tv, "tmdb", "2", "Severance", Some(2022), &[]),
        ]);
        let keep = |kind, year| {
            out.iter()
                .filter(|m| Filter { kind, year }.keeps(m))
                .count()
        };
        assert_eq!(keep(None, None), 2);
        assert_eq!(keep(Some(Kind::Tv), None), 1);
        assert_eq!(keep(None, Some(2021)), 1);
        assert_eq!(keep(Some(Kind::Movie), Some(2022)), 0);
    }
}

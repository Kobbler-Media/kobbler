//! How a list is asked for: in a URL, and as kept for a row people made.

use kobbler_core::runtime_config::{ANY_LANGUAGE, RuntimeConfig, is_language_code};
use kobbler_core::sections::SectionSet;
use kobbler_metadata::video_metadata::tmdb::title_lists::{
    Narrow, ReleaseOrder, ShowStatus, TitleList,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use time::Date;
use time::macros::format_description;

use crate::title_lists::{Filter, genre_named};

/// How far back New Releases goes unless asked.
const NEW_DAYS: i64 = 90;
/// Further back than film goes, which is how a client asks for all time.
const MAX_DAYS: i64 = 55_000;
/// Under this a score means little, and most of what TMDB lists is nothing anyone has heard of.
const MIN_VOTES: u32 = 10;

/// US film ratings, the ones the library's own ratings are in.
pub const CERTIFICATES: &[&str] = &["G", "PG", "PG-13", "R", "NC-17"];

/// The server's settings for what a list doesn't say itself.
#[derive(Debug, Clone, Default)]
pub struct Usual {
    pub region: String,
    /// A code, or `ANY_LANGUAGE`.
    pub language: String,
}

impl Usual {
    /// The language to narrow by, `asked` being what a list says; `None` is every language.
    pub fn language(&self, asked: Option<&str>) -> Result<Option<String>, String> {
        match asked.unwrap_or(&self.language) {
            "" | ANY_LANGUAGE => Ok(None),
            code if is_language_code(code) => Ok(Some(code.to_string())),
            other => Err(format!("Invalid language: {other}")),
        }
    }
}

impl From<&RuntimeConfig> for Usual {
    fn from(config: &RuntimeConfig) -> Self {
        Self {
            region: config.discover_region.clone(),
            language: config.discover_language.clone(),
        }
    }
}

/// All text, as a query string has it. Several ids go in one value with commas between.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ListParams {
    #[serde(rename = "type", skip_serializing_if = "Option::is_none")]
    pub title_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sort: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub days: Option<String>,
    /// `YYYY-MM-DD`, instead of `days`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_score: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_votes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub service: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keywords: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub without_keywords: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub studio: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub network: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime_min: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime_max: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    /// `day` or `week`, for Trending.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window: Option<String>,
}

pub fn list_named(name: &str) -> Option<TitleList> {
    match name {
        "new" => Some(TitleList::New),
        "popular" => Some(TitleList::Popular),
        "upcoming" => Some(TitleList::Upcoming),
        "trending" => Some(TitleList::Trending),
        _ => None,
    }
}

fn text(value: &Option<String>) -> Option<&str> {
    value.as_deref().filter(|v| !v.is_empty())
}

fn number<T: std::str::FromStr>(name: &str, value: &Option<String>) -> Result<Option<T>, String> {
    text(value)
        .map(|v| v.parse().map_err(|_| format!("Invalid {name}: {v}")))
        .transpose()
}

pub fn ids(name: &str, value: &Option<String>) -> Result<Vec<u32>, String> {
    text(value)
        .into_iter()
        .flat_map(|v| v.split(','))
        .map(|id| id.parse().map_err(|_| format!("Invalid {name}: {id}")))
        .collect()
}

fn date(name: &str, value: &Option<String>) -> Result<Option<Date>, String> {
    text(value)
        .map(|v| {
            Date::parse(v, format_description!("[year]-[month]-[day]"))
                .map_err(|_| format!("Invalid {name}: {v}"))
        })
        .transpose()
}

/// The stricter of two limits; `None` when either is no number.
fn stricter(a: &str, b: &str, keep: fn(f64, f64) -> f64) -> Option<String> {
    let (x, y) = (a.parse().ok()?, b.parse().ok()?);
    Some(if keep(x, y) == x { a } else { b }.to_string())
}

impl ListParams {
    /// These held to `page` as well, or `None` when nothing can be in both.
    pub fn within(&self, page: &ListParams) -> Option<ListParams> {
        let fields = |params: &ListParams| match serde_json::to_value(params) {
            Ok(Value::Object(fields)) => fields,
            _ => Map::new(),
        };
        let mut both = fields(self);
        for (name, wanted) in fields(page) {
            let wanted = wanted.as_str().unwrap_or_default().to_string();
            let own = both.get(&name).and_then(Value::as_str).unwrap_or_default();
            let held = match name.as_str() {
                _ if own.is_empty() || own == wanted => wanted,
                "days" | "from" | "to" => wanted,
                "language" if wanted == ANY_LANGUAGE => own.to_string(),
                "language" if own == ANY_LANGUAGE => wanted,
                "min_score" | "min_votes" | "runtime_min" => stricter(own, &wanted, f64::max)?,
                "runtime_max" => stricter(own, &wanted, f64::min)?,
                "service" => {
                    let shared: Vec<&str> = own
                        .split(',')
                        .filter(|id| wanted.split(',').any(|w| w == *id))
                        .collect();
                    if shared.is_empty() {
                        return None;
                    }
                    shared.join(",")
                }
                _ => return None,
            };
            both.insert(name, Value::String(held));
        }
        serde_json::from_value(Value::Object(both)).ok()
    }

    /// A studio, a network or a subject.
    fn names_a_source(&self) -> bool {
        [&self.studio, &self.network, &self.keywords]
            .into_iter()
            .any(|v| text(v).is_some())
    }

    pub fn filter(
        &self,
        list: TitleList,
        usual: &Usual,
        sections: SectionSet,
    ) -> Result<Filter, String> {
        let (movies, shows) = match text(&self.title_type) {
            None => (true, true),
            Some("movie") => (true, false),
            Some("tv") => (false, true),
            Some(other) => return Err(format!("Invalid type: {other}")),
        };
        let order = match (text(&self.sort), list) {
            (Some(_), TitleList::Trending) => return Err("Trending can't be sorted".into()),
            (Some(_), TitleList::Upcoming) => return Err("Upcoming can't be sorted".into()),
            (Some("newest"), _) | (None, TitleList::New) => ReleaseOrder::Newest,
            (Some("rating"), _) => ReleaseOrder::Rating,
            (Some("popular") | None, _) => ReleaseOrder::Popular,
            (Some(other), _) => return Err(format!("Invalid sort: {other}")),
        };
        // What is popular or trending stands on that, votes or not; any other order needs them.
        let min_votes = match list {
            TitleList::New => MIN_VOTES,
            _ if order != ReleaseOrder::Popular => MIN_VOTES,
            _ => 0,
        };
        let genre = text(&self.genre)
            .map(|name| genre_named(name).ok_or(format!("Unknown genre: {name}")))
            .transpose()?;
        let narrow = Narrow {
            services: ids("service", &self.service)?,
            keywords: ids("keywords", &self.keywords)?,
            without_keywords: ids("without_keywords", &self.without_keywords)?,
            language: match text(&self.language) {
                // Whoever picks a studio from Japan means its films as they are.
                None if self.names_a_source() => None,
                asked => usual.language(asked)?,
            },
            runtime_min: number("runtime_min", &self.runtime_min)?,
            runtime_max: number("runtime_max", &self.runtime_max)?,
            studio: number("studio", &self.studio)?,
            certificate: text(&self.certificate)
                .map(|c| {
                    CERTIFICATES
                        .contains(&c)
                        .then(|| c.to_string())
                        .ok_or(format!("Invalid certificate: {c}"))
                })
                .transpose()?,
            network: number("network", &self.network)?,
            status: match text(&self.status) {
                None => None,
                Some("returning") => Some(ShowStatus::Returning),
                Some("ended") => Some(ShowStatus::Ended),
                Some("cancelled") => Some(ShowStatus::Cancelled),
                Some(other) => return Err(format!("Invalid status: {other}")),
            },
            today: match (text(&self.window), list) {
                (None | Some("week"), _) => false,
                (Some("day"), TitleList::Trending) => true,
                (Some(other), _) => return Err(format!("Invalid window: {other}")),
            },
        };
        if list == TitleList::Trending
            && (!narrow.services.is_empty()
                || !narrow.keywords.is_empty()
                || !narrow.without_keywords.is_empty()
                || narrow.runtime_min.is_some()
                || narrow.runtime_max.is_some()
                || narrow.studio.is_some()
                || narrow.certificate.is_some()
                || narrow.network.is_some()
                || narrow.status.is_some())
        {
            return Err(
                "Trending can only be narrowed by genre, date, score, votes and language".into(),
            );
        }
        // What only films or only shows have leaves the other out.
        let films_only = narrow.studio.is_some() || narrow.certificate.is_some();
        let shows_only = narrow.network.is_some() || narrow.status.is_some();
        let days = number::<i64>("days", &self.days)?
            .or((list == TitleList::New).then_some(NEW_DAYS))
            .map(|days| days.clamp(1, MAX_DAYS));
        Ok(Filter {
            list,
            movies: movies && !shows_only && sections.has_title("movie"),
            shows: shows && !films_only && sections.has_title("tv"),
            region: usual.region.clone(),
            days,
            from: date("from", &self.from)?,
            to: date("to", &self.to)?,
            order,
            min_votes: number("min_votes", &self.min_votes)?.unwrap_or(min_votes),
            min_score: number("min_score", &self.min_score)?,
            genre,
            narrow,
        })
    }
}

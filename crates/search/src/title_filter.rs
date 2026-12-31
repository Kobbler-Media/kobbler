//! What a search for films and shows is held to besides its words.

use serde::Deserialize;

use crate::title_lists::{Genre, genre_named};

#[derive(Debug, Default, Deserialize)]
pub struct TitleFilterParams {
    pub genre: Option<String>,
    pub min_score: Option<f64>,
    pub year_from: Option<i32>,
    pub year_to: Option<i32>,
}

pub struct TitleFilter {
    genre: Option<&'static Genre>,
    min_score: Option<f64>,
    year_from: Option<i32>,
    year_to: Option<i32>,
}

impl TitleFilterParams {
    /// `None` when nothing is asked for; `Err` says what is wrong.
    pub fn filter(self) -> Result<Option<TitleFilter>, String> {
        let genre = self
            .genre
            .filter(|g| !g.is_empty())
            .map(|name| genre_named(&name).ok_or(format!("Unknown genre: {name}")))
            .transpose()?;
        let filter = TitleFilter {
            genre,
            min_score: self.min_score,
            year_from: self.year_from,
            year_to: self.year_to,
        };
        let any = filter.genre.is_some()
            || filter.min_score.is_some()
            || filter.year_from.is_some()
            || filter.year_to.is_some();
        Ok(any.then_some(filter))
    }
}

impl TitleFilter {
    pub fn holds(&self, genres: &[String], score: Option<f64>, year: Option<i32>) -> bool {
        self.genre.is_none_or(|g| {
            let names = g.names();
            genres.iter().any(|have| names.contains(&have.as_str()))
        }) && self
            .min_score
            .is_none_or(|min| score.is_some_and(|s| s >= min))
            && self
                .year_from
                .is_none_or(|from| year.is_some_and(|y| y >= from))
            && self.year_to.is_none_or(|to| year.is_some_and(|y| y <= to))
    }

    /// The same as a Meilisearch filter over films and shows.
    pub fn meili(&self) -> String {
        let mut parts = Vec::new();
        if let Some(genre) = self.genre {
            let names: Vec<String> = genre.names().iter().map(|n| format!("\"{n}\"")).collect();
            parts.push(format!("genres IN [{}]", names.join(", ")));
        }
        if let Some(min) = self.min_score {
            parts.push(format!("rating >= {min}"));
        }
        if let Some(from) = self.year_from {
            parts.push(format!("year >= {from}"));
        }
        if let Some(to) = self.year_to {
            parts.push(format!("year <= {to}"));
        }
        parts.join(" AND ")
    }
}

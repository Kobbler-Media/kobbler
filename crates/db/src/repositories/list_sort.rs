//! The orders a library list can be asked for, one key or several stacked: `size_desc,title`.

use super::storage_usage::LibraryKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Column {
    Title,
    CreatedAt,
    Year,
    Rating,
    NextAiring,
    Size,
    FileDate,
    Watched,
}

impl Column {
    /// Read from [`LibraryKind::usage_join`] rather than from the title's own row.
    fn is_usage(self) -> bool {
        matches!(self, Self::Size | Self::FileDate | Self::Watched)
    }

    fn applies_to(self, kind: LibraryKind) -> bool {
        match self {
            Self::Year | Self::Rating => kind != LibraryKind::Book,
            Self::NextAiring => kind == LibraryKind::Show,
            _ => true,
        }
    }

    fn sql(self, table: &str) -> String {
        match self {
            Self::Title => format!("COALESCE({table}.sort_title, {table}.title)"),
            Self::CreatedAt => format!("{table}.created_at"),
            Self::Year => format!("{table}.year"),
            Self::Rating => format!("{table}.rating"),
            // Sports leagues come without one, only their events have dates.
            Self::NextAiring => format!(
                "COALESCE({table}.next_airing, (SELECT min(e.air_date) FROM tv_episodes e \
                 JOIN tv_seasons s ON s.id = e.season_id \
                 WHERE s.show_id = {table}.id AND e.air_date >= CURRENT_DATE))"
            ),
            Self::Size => "usage.size_bytes".to_string(),
            Self::FileDate => "usage.file_date".to_string(),
            Self::Watched => "usage.last_watched".to_string(),
        }
    }

    /// Exact sizes, times and ratings hardly ever tie, so an order with another stacked below
    /// it groups by these instead: sizes by doubling, dates by year or day, ratings by point.
    fn band_sql(self, table: &str) -> String {
        let column = self.sql(table);
        match self {
            Self::Size => format!("floor(log(2, greatest({column}, 1)::numeric))"),
            Self::FileDate | Self::Watched => format!("date_trunc('year', {column}, 'UTC')"),
            Self::CreatedAt => format!("date_trunc('day', {column}, 'UTC')"),
            Self::Rating => format!("floor({column})"),
            Self::Title | Self::Year | Self::NextAiring => column,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Key {
    column: Column,
    descending: bool,
}

impl Key {
    fn parse(key: &str) -> Option<Self> {
        let (column, descending) = match key {
            "title" => (Column::Title, false),
            "title_desc" => (Column::Title, true),
            "created_at" => (Column::CreatedAt, true),
            "created_at_asc" => (Column::CreatedAt, false),
            "year_desc" => (Column::Year, true),
            "year_asc" => (Column::Year, false),
            "rating_desc" => (Column::Rating, true),
            "rating_asc" => (Column::Rating, false),
            "next_airing" => (Column::NextAiring, false),
            "size_desc" => (Column::Size, true),
            "size_asc" => (Column::Size, false),
            "file_date_desc" => (Column::FileDate, true),
            "file_date_asc" => (Column::FileDate, false),
            "watched_desc" => (Column::Watched, true),
            "watched_asc" => (Column::Watched, false),
            _ => return None,
        };
        Some(Self { column, descending })
    }

    fn term(self, expr: &str) -> String {
        let direction = if self.descending { "DESC" } else { "ASC" };
        // Never watched is longer ago than any date.
        let nulls = match (self.column, self.descending) {
            (Column::Watched, false) => "FIRST",
            _ => "LAST",
        };
        format!("{expr} {direction} NULLS {nulls}")
    }
}

/// A key this list does not have, or has already been given.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
#[error("cannot sort by {0:?}")]
pub struct UnknownSort(String);

/// Any order but plain title, which pages by the last title seen instead of by offset.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ListSort(Vec<Key>);

impl ListSort {
    /// `None` for plain title order.
    pub fn parse(kind: LibraryKind, sort: Option<&str>) -> Result<Option<Self>, UnknownSort> {
        let Some(sort) = sort.filter(|s| !s.is_empty() && *s != "title") else {
            return Ok(None);
        };
        let mut keys: Vec<Key> = Vec::new();
        for name in sort.split(',') {
            let key = Key::parse(name)
                .filter(|key| key.column.applies_to(kind))
                .filter(|key| keys.iter().all(|k| k.column != key.column))
                .ok_or_else(|| UnknownSort(name.to_string()))?;
            keys.push(key);
        }
        Ok(Some(Self(keys)))
    }

    /// Whether the query has to carry [`LibraryKind::usage_join`].
    pub fn needs_usage(&self) -> bool {
        self.0.iter().any(|key| key.column.is_usage())
    }

    /// The `ORDER BY` terms. `table` is the titles' table or its alias. A list led by disk use
    /// puts titles without files last in either direction.
    pub fn order_by(&self, table: &str) -> String {
        let mut terms = Vec::new();
        if self.0.first().is_some_and(|key| key.column.is_usage()) {
            terms.push("(usage.title_id IS NULL)".to_string());
        }
        if let Some((finest, coarser)) = self.0.split_last() {
            terms.extend(
                coarser
                    .iter()
                    .map(|key| key.term(&key.column.band_sql(table))),
            );
            terms.push(finest.term(&finest.column.sql(table)));
        }
        if self.0.iter().all(|key| key.column != Column::Title) {
            terms.push(format!("{} ASC", Column::Title.sql(table)));
        }
        terms.push(format!("{table}.id ASC"));
        terms.join(", ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_the_keys_a_kind_has_once_each() {
        use LibraryKind::{Book, Movie, Show};
        let cases = [
            (Movie, "size_desc,title", true),
            (Movie, "year_desc,rating_desc,title", true),
            (Movie, "next_airing", false),
            (Show, "next_airing,title", true),
            (Book, "rating_desc", false),
            (Book, "created_at,title_desc", true),
            (Movie, "size_desc,size_asc", false),
            (Movie, "size_desc,bogus", false),
        ];
        for (kind, sort, valid) in cases {
            assert_eq!(
                ListSort::parse(kind, Some(sort)).is_ok_and(|s| s.is_some()),
                valid,
                "{kind:?} {sort:?}"
            );
        }
        for plain in [None, Some(""), Some("title")] {
            assert_eq!(ListSort::parse(Movie, plain), Ok(None));
        }
    }

    #[test]
    fn every_order_ends_on_a_unique_key() {
        let cases = [
            (
                "size_desc,title_desc",
                "(usage.title_id IS NULL), floor(log(2, greatest(usage.size_bytes, 1)::numeric)) DESC NULLS LAST, COALESCE(movies.sort_title, movies.title) DESC NULLS LAST, movies.id ASC",
            ),
            (
                "year_asc",
                "movies.year ASC NULLS LAST, COALESCE(movies.sort_title, movies.title) ASC, movies.id ASC",
            ),
        ];
        for (sort, want) in cases {
            let order = ListSort::parse(LibraryKind::Movie, Some(sort))
                .unwrap()
                .unwrap()
                .order_by("movies");
            assert_eq!(order, want);
        }
    }
}

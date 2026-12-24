//! What a person's sections mean for the queries behind Home, Up Next and the calendar.

use kobbler_core::sections::{Section, SectionSet};
use kobbler_db::repositories::dashboard::BookShelf;
use std::future::Future;

/// Which of `tv_shows.content_category` to read.
#[derive(Clone, Copy)]
pub enum Shows {
    None,
    Only(&'static str),
    All,
}

impl Shows {
    pub fn of(sections: SectionSet) -> Self {
        match (sections.has(Section::Tv), sections.has(Section::Sports)) {
            (true, true) => Shows::All,
            (true, false) => Shows::Only("tv"),
            (false, true) => Shows::Only("sport"),
            (false, false) => Shows::None,
        }
    }

    pub fn any(self) -> bool {
        !matches!(self, Shows::None)
    }

    pub fn category(self) -> Option<&'static str> {
        match self {
            Shows::Only(category) => Some(category),
            _ => None,
        }
    }
}

pub fn book_shelf(sections: SectionSet) -> Option<BookShelf> {
    match (
        sections.has(Section::Books),
        sections.has(Section::Audiobooks),
    ) {
        (true, true) => Some(BookShelf::Any),
        (true, false) => Some(BookShelf::Ebook),
        (false, true) => Some(BookShelf::Audiobook),
        (false, false) => None,
    }
}

/// Runs a query only when something on the page will show it.
pub async fn when<T, E>(
    wanted: bool,
    query: impl Future<Output = Result<Vec<T>, E>>,
) -> Result<Vec<T>, E> {
    if wanted { query.await } else { Ok(Vec::new()) }
}

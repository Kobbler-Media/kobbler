//! Where in a list a page request starts, and the cursors to the pages around it.
//!
//! Title order pages by the last title seen. Every other order has no such key, so its
//! cursor is a row offset and it only pages forward.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use uuid::Uuid;

use super::helpers::{NameCursor, decode_name_cursor, encode_name_cursor};
use kobbler_db::repositories::PaginationDirection;

const OFFSET_PREFIX: &str = "offset:";

pub fn encode_offset_cursor(offset: i64) -> String {
    URL_SAFE_NO_PAD.encode(format!("{OFFSET_PREFIX}{offset}"))
}

pub fn decode_offset_cursor(cursor: &str) -> Option<i64> {
    let bytes = URL_SAFE_NO_PAD.decode(cursor).ok()?;
    let offset = std::str::from_utf8(&bytes)
        .ok()?
        .strip_prefix(OFFSET_PREFIX)?
        .parse()
        .ok()?;
    (offset >= 0).then_some(offset)
}

pub struct ListPage {
    pub direction: PaginationDirection,
    pub cursor_title: Option<String>,
    pub cursor_id: Option<Uuid>,
    pub offset: i64,
    by_title: bool,
}

impl ListPage {
    pub fn parse(sort: Option<&str>, cursor: Option<&str>, direction: Option<&str>) -> Self {
        let by_title = sort.is_none_or(|s| s == "title");
        if !by_title {
            return Self {
                direction: PaginationDirection::Forward,
                cursor_title: None,
                cursor_id: None,
                offset: cursor.and_then(decode_offset_cursor).unwrap_or(0),
                by_title,
            };
        }
        let cursor = cursor.and_then(decode_name_cursor);
        Self {
            direction: match direction {
                Some("backward") => PaginationDirection::Backward,
                _ => PaginationDirection::Forward,
            },
            cursor_id: cursor.as_ref().map(|c| c.id),
            cursor_title: cursor.map(|c| c.name),
            offset: 0,
            by_title,
        }
    }

    pub fn is_first(&self) -> bool {
        self.cursor_title.is_none() && self.offset == 0
    }

    /// `(next, previous)` for a window already trimmed to `items`.
    pub fn cursors<T>(
        &self,
        items: &[T],
        has_previous: bool,
        has_next: bool,
        name_cursor: impl Fn(&T) -> NameCursor,
    ) -> (Option<String>, Option<String>) {
        if !self.by_title {
            let next = self.offset + items.len() as i64;
            return (has_next.then(|| encode_offset_cursor(next)), None);
        }
        let encode = |item: &T| encode_name_cursor(&name_cursor(item));
        (
            items.last().filter(|_| has_next).map(encode),
            items.first().filter(|_| has_previous).map(encode),
        )
    }
}

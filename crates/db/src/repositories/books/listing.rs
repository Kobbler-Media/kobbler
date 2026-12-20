//! The books list, and the count and alphabet bar that have to agree with it.

use super::queries::{
    LibraryBookRow, SYNCED_EXPR, entitlement_join, library_book_joins, library_book_select,
    pending_sync_expr, row_to_library_book,
};
use crate::repositories::list_sort::ListSort;
use crate::repositories::storage_usage::LibraryKind;
use crate::repositories::{PaginationDirection, Result, genre_filter, letters};
use sqlx::postgres::PgArguments;
use sqlx::{Arguments, Encode, Executor, Postgres, Type};
use time::OffsetDateTime;
use uuid::Uuid;

/// Search term for book listing (supports negation and phrases).
#[derive(Debug, Clone)]
pub struct SearchTerm {
    pub pattern: String,
    pub negated: bool,
}

/// The expression every title-ordered book query sorts and paginates on. Cursors must
/// carry this value (see `LibraryBookRow::sort_title`), not the raw title.
const SORT_TITLE_EXPR: &str = "COALESCE(b.sort_title, b.title)";

/// Sort field for book listing.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum BookSortField {
    /// Sort by title alphabetically (A-Z).
    #[default]
    Title,
    /// Sort by created_at (most recent first).
    CreatedAt,
}

/// Cursor value that can be either a title string or a timestamp.
#[derive(Debug, Clone)]
pub enum BookCursor {
    /// Cursor for title-based pagination (title, id).
    Title(String, Uuid),
    /// Cursor for created_at-based pagination (timestamp, id).
    CreatedAt(OffsetDateTime, Uuid),
}

/// Filter parameters for book listing.
#[derive(Debug, Clone, Default)]
pub struct BookListFilter {
    /// Whose Synced/Pending state to compute. `Uuid::nil()` matches no user and
    /// no device, leaving only ALL_USERS entitlements visible.
    pub user_id: Uuid,
    /// Cursor for pagination - type depends on sort_field.
    pub cursor: Option<BookCursor>,
    /// Sort field for pagination.
    pub sort_field: BookSortField,
    /// Pagination direction (forward or backward from cursor).
    pub direction: PaginationDirection,
    /// Search terms (will be wrapped with %). Used for ILIKE fallback.
    pub search_terms: Vec<SearchTerm>,
    /// Pre-filtered IDs from search backend (takes precedence over search_terms).
    /// When provided, the query filters by these IDs instead of using ILIKE.
    pub search_ids: Option<Vec<Uuid>>,
    /// Filter by in_library status.
    pub in_library: Option<bool>,
    /// Filter by want_status.
    pub want_status: Option<String>,
    /// Filter type: "all", "synced", or "pending".
    pub filter_type: String,
    /// Filter by genre name, whatever its case.
    pub genre: Option<String>,
    /// Filter to books that have audiobook files.
    pub has_audiobook: Option<bool>,
    /// Filter by media format: "ebook" or "audiobook".
    /// For library books, checks file existence; for wanted books, checks want_format.
    pub format: Option<String>,
    /// Filter to books with no media root (orphaned).
    pub orphaned: Option<bool>,
    /// Orders by this instead of `sort_field`, starting this many rows in.
    pub list_sort: Option<(ListSort, i64)>,
    /// Whose watching a watched order goes by; everyone's when `None`.
    pub watched_by: Option<Uuid>,
    /// Limit results (fetches limit+1 for has_more).
    pub limit: i64,
}

/// A book is in the library once it has a file of either kind — a want with no file yet
/// is a record of an intention, not a book on a shelf.
///
/// Written against the alias `b`, and shared with the alphabet bar so the bar and the
/// list it belongs to cannot disagree about what the shelf holds.
const IN_LIBRARY: &str = "(EXISTS (SELECT 1 FROM book_files bf_lib WHERE bf_lib.book_id = b.id) OR EXISTS (SELECT 1 FROM audiobook_files af_lib WHERE af_lib.book_id = b.id))";

/// The complement of [`IN_LIBRARY`].
const NOT_IN_LIBRARY: &str = "NOT (EXISTS (SELECT 1 FROM book_files bf_lib WHERE bf_lib.book_id = b.id) OR EXISTS (SELECT 1 FROM audiobook_files af_lib WHERE af_lib.book_id = b.id))";

/// The SQL that decides whether a book counts as an ebook or an audiobook.
///
/// A book in the library is judged on the files it has; one that is only wanted has none
/// yet, so it is judged on the format it was wanted in. Shared by the list queries and
/// the alphabet bar, which have to agree on what the shelf contains or the bar jumps to
/// a book the list does not show.
fn format_condition(format: &str) -> Option<&'static str> {
    match format {
        "audiobook" => Some(
            "(((EXISTS (SELECT 1 FROM book_files bf_lib WHERE bf_lib.book_id = b.id) OR EXISTS (SELECT 1 FROM audiobook_files af_lib WHERE af_lib.book_id = b.id)) AND EXISTS (SELECT 1 FROM audiobook_files af2 WHERE af2.book_id = b.id)) \
             OR (NOT (EXISTS (SELECT 1 FROM book_files bf_lib2 WHERE bf_lib2.book_id = b.id) OR EXISTS (SELECT 1 FROM audiobook_files af_lib2 WHERE af_lib2.book_id = b.id)) AND b.want_format IN ('audiobook', 'both')))",
        ),
        "ebook" => Some(
            "(((EXISTS (SELECT 1 FROM book_files bf_lib WHERE bf_lib.book_id = b.id) OR EXISTS (SELECT 1 FROM audiobook_files af_lib WHERE af_lib.book_id = b.id)) AND EXISTS (SELECT 1 FROM book_files bf2 WHERE bf2.book_id = b.id)) \
             OR (NOT (EXISTS (SELECT 1 FROM book_files bf_lib2 WHERE bf_lib2.book_id = b.id) OR EXISTS (SELECT 1 FROM audiobook_files af_lib2 WHERE af_lib2.book_id = b.id)) AND b.want_format IN ('ebook', 'both')))",
        ),
        _ => None,
    }
}

/// A `want_status` filter that names a group of statuses instead of one: `active` for every
/// want still being chased, `library_visible` for those and the books already held.
fn want_group_condition(want_status: &str) -> Option<String> {
    let active = crate::repositories::active_want_sql("b.want_status");
    match want_status {
        "active" => Some(active),
        "library_visible" => Some(format!("({IN_LIBRARY} OR {active})")),
        _ => None,
    }
}

/// Conditions on `books b`, with the values they bind.
#[derive(Default)]
struct Conditions {
    sql: Vec<String>,
    args: PgArguments,
}

impl Conditions {
    /// Binds a value and returns its placeholder.
    fn bind<'q, T>(&mut self, value: T) -> String
    where
        T: Encode<'q, Postgres> + Type<Postgres> + 'q,
    {
        self.args
            .add(value)
            .expect("text, ids and timestamps always encode");
        format!("${}", self.args.len())
    }

    fn push(&mut self, condition: impl Into<String>) {
        self.sql.push(condition.into());
    }

    fn where_sql(&self) -> String {
        self.sql.join(" AND ")
    }

    /// Everything in the filter that decides whether a book is listed, leaving out where the
    /// page starts.
    fn of(filter: &BookListFilter) -> Self {
        let mut c = Self::default();
        c.push("b.ingest_status IS NULL");
        match filter.in_library {
            Some(true) => c.push(IN_LIBRARY),
            Some(false) => c.push(NOT_IN_LIBRARY),
            None => {}
        }
        match &filter.search_ids {
            Some(ids) => {
                let ids = c.bind(ids.clone());
                c.push(format!("b.id = ANY({ids}::uuid[])"));
            }
            None => filter.search_terms.iter().for_each(|term| c.search(term)),
        }
        if let Some(status) = &filter.want_status {
            let condition = want_group_condition(status)
                .unwrap_or_else(|| format!("b.want_status = {}", c.bind(status.clone())));
            c.push(condition);
        }
        if let Some(genre) = genre_filter(filter.genre.as_deref()) {
            let genre = c.bind(genre.to_string());
            c.push(format!(
                "EXISTS (SELECT 1 FROM book_genres bg_f JOIN genres g_f ON g_f.id = bg_f.genre_id
                         WHERE bg_f.book_id = b.id AND lower(g_f.name) = lower({genre}))"
            ));
        }
        if let Some(has_audio) = filter.has_audiobook {
            let negate = if has_audio { "" } else { "NOT " };
            c.push(format!(
                "{negate}EXISTS (SELECT 1 FROM audiobook_files af WHERE af.book_id = b.id)"
            ));
        }
        if let Some(condition) = filter.format.as_deref().and_then(format_condition) {
            c.push(condition);
        }
        if let Some(orphaned) = filter.orphaned {
            let negate = if orphaned { "" } else { "NOT " };
            c.push(format!("b.media_root_id IS {negate}NULL"));
        }
        c.sync_state(&filter.filter_type, filter.user_id);
        c
    }

    fn sync_state(&mut self, filter_type: &str, user_id: Uuid) {
        if !matches!(filter_type, "synced" | "pending") {
            return;
        }
        let user = self.bind(user_id);
        let pending = pending_sync_expr(&user);
        let having = if filter_type == "synced" {
            format!("{SYNCED_EXPR} AND NOT {pending}")
        } else {
            pending
        };
        self.push(format!(
            "b.id IN (SELECT b.id FROM books b {} GROUP BY b.id HAVING {having})",
            entitlement_join(&user)
        ));
    }

    /// Matches title, series or author by text; a UUID matches any of their ids.
    fn search(&mut self, term: &SearchTerm) {
        let text = term.pattern.trim();
        if text.is_empty() {
            return;
        }
        let negate = if term.negated { "NOT " } else { "" };
        let condition = if let Ok(id) = Uuid::parse_str(text) {
            let id = self.bind(id);
            format!(
                "(b.id = {id}
                  OR EXISTS (SELECT 1 FROM book_series bs_q WHERE bs_q.book_id = b.id AND bs_q.series_id = {id})
                  OR EXISTS (SELECT 1 FROM book_authors ba_q WHERE ba_q.book_id = b.id AND ba_q.author_id = {id}))"
            )
        } else {
            let like = self.bind(format!("%{text}%"));
            format!(
                "(b.title ILIKE {like}
                  OR EXISTS (SELECT 1 FROM book_series bs_q JOIN series s_q ON s_q.id = bs_q.series_id
                             WHERE bs_q.book_id = b.id AND bs_q.is_primary AND s_q.name ILIKE {like})
                  OR EXISTS (SELECT 1 FROM book_authors ba_q JOIN authors a_q ON a_q.id = ba_q.author_id
                             WHERE ba_q.book_id = b.id AND a_q.name ILIKE {like}))"
            )
        };
        self.push(format!("{negate}{condition}"));
    }

    /// The rows on `direction`'s side of `cursor`. Newest first runs against the clock.
    fn beyond(&mut self, cursor: &BookCursor, direction: PaginationDirection) {
        let forward = direction == PaginationDirection::Forward;
        let (column, value, id, ascending) = match cursor {
            BookCursor::Title(title, id) => (SORT_TITLE_EXPR, self.bind(title.clone()), id, true),
            BookCursor::CreatedAt(at, id) => ("b.created_at", self.bind(*at), id, false),
        };
        let id = self.bind(*id);
        let op = if forward == ascending { ">" } else { "<" };
        self.push(format!("({column}, b.id) {op} ({value}, {id})"));
    }
}

/// One page of books, with a row past `limit` when there are more. Supports both forward and
/// backward pagination via the direction field.
pub async fn list_with_filters<'e, E>(
    exec: E,
    filter: &BookListFilter,
) -> Result<Vec<LibraryBookRow>>
where
    E: Executor<'e, Database = Postgres>,
{
    if filter.search_ids.as_ref().is_some_and(Vec::is_empty) {
        return Ok(vec![]);
    }

    let mut c = Conditions::of(filter);
    if let Some(cursor) = &filter.cursor {
        c.beyond(cursor, filter.direction);
    }
    let where_sql = c.where_sql();

    let usage_join = match &filter.list_sort {
        Some((sort, _)) if sort.needs_usage() => LibraryKind::Book.usage_join(
            "b.id",
            &format!("SELECT b.id FROM books b WHERE {where_sql}"),
            filter.watched_by,
        ),
        _ => String::new(),
    };

    let (order, offset) = if let Some(ids) = &filter.search_ids {
        let ids = c.bind(ids.clone());
        (format!("array_position({ids}::uuid[], b.id), b.id"), 0)
    } else if let Some((sort, offset)) = &filter.list_sort {
        (sort.order_by("b"), *offset)
    } else {
        let (column, ascending) = match filter.sort_field {
            BookSortField::Title => (SORT_TITLE_EXPR, true),
            BookSortField::CreatedAt => ("b.created_at", false),
        };
        let forward = filter.direction == PaginationDirection::Forward;
        let direction = if forward == ascending { "ASC" } else { "DESC" };
        (format!("{column} {direction}, b.id {direction}"), 0)
    };

    let limit = c.bind(filter.limit + 1);
    let user = c.bind(filter.user_id);
    // The page is cut before anything is joined to it: files, authors, genres and sync state
    // are only worked out for the books shown.
    let sql = format!(
        r#"
        WITH page AS (
            SELECT b.id, row_number() OVER (ORDER BY {order}) AS position
            FROM books b{usage_join}
            WHERE {where_sql}
            ORDER BY {order}
            LIMIT {limit} OFFSET {offset}
        )
        SELECT {select}
        {joins}
        JOIN page ON page.id = b.id
        GROUP BY b.id, bs.series_id, bs.series_index, s.name, page.position
        ORDER BY page.position
        "#,
        select = library_book_select(&user),
        joins = library_book_joins(&user),
    );

    let rows = sqlx::query_with(sqlx::AssertSqlSafe(sql), c.args)
        .fetch_all(exec)
        .await?;
    Ok(rows.into_iter().map(row_to_library_book).collect())
}

async fn count<'e, E>(exec: E, conditions: Conditions) -> Result<i64>
where
    E: Executor<'e, Database = Postgres>,
{
    let sql = format!(
        "SELECT COUNT(*) FROM books b WHERE {}",
        conditions.where_sql()
    );
    Ok(
        sqlx::query_scalar_with(sqlx::AssertSqlSafe(sql), conditions.args)
            .fetch_one(exec)
            .await?,
    )
}

/// How many books the list holds in all, wherever the page starts.
pub async fn count_with_filters<'e, E>(exec: E, filter: &BookListFilter) -> Result<i64>
where
    E: Executor<'e, Database = Postgres>,
{
    count(exec, Conditions::of(filter)).await
}

/// How many of the list's books come before `cursor`.
pub async fn count_before<'e, E>(
    exec: E,
    filter: &BookListFilter,
    cursor: &BookCursor,
) -> Result<i64>
where
    E: Executor<'e, Database = Postgres>,
{
    let mut conditions = Conditions::of(filter);
    conditions.beyond(cursor, PaginationDirection::Backward);
    count(exec, conditions).await
}

/// The `(id, title)` of the list's first book under a letter (A-Z, or "#" for the rest).
pub async fn first_by_letter<'e, E>(
    exec: E,
    letter: &str,
    filter: &BookListFilter,
) -> Result<Option<(Uuid, String)>>
where
    E: Executor<'e, Database = Postgres>,
{
    let mut c = Conditions::of(filter);
    let letter = c.bind(letter.to_uppercase());
    c.push(format!("{} = {letter}", letters::LETTER_EXPR));
    let sql = format!(
        "SELECT b.id, b.title FROM books b WHERE {} ORDER BY {SORT_TITLE_EXPR} ASC, b.id ASC LIMIT 1",
        c.where_sql()
    );
    Ok(sqlx::query_as_with(sqlx::AssertSqlSafe(sql), c.args)
        .fetch_optional(exec)
        .await?)
}

/// The letters the list has a book under, "#" last.
pub async fn available_letters<'e, E>(exec: E, filter: &BookListFilter) -> Result<Vec<String>>
where
    E: Executor<'e, Database = Postgres>,
{
    let c = Conditions::of(filter);
    Ok(letters::letters_with(exec, "books b", &c.where_sql(), c.args).await?)
}

/// Genre with book count.
#[derive(Debug, sqlx::FromRow)]
pub struct GenreWithCount {
    pub id: Uuid,
    pub name: String,
    pub book_count: i64,
}

/// The genres of the list's books, by name.
pub async fn genre_counts<'e, E>(exec: E, filter: &BookListFilter) -> Result<Vec<GenreWithCount>>
where
    E: Executor<'e, Database = Postgres>,
{
    let c = Conditions::of(filter);
    let sql = format!(
        "SELECT g.id, g.name, COUNT(*) AS book_count
         FROM books b
         JOIN book_genres bg ON bg.book_id = b.id
         JOIN genres g ON g.id = bg.genre_id
         WHERE {}
         GROUP BY g.id
         ORDER BY g.name",
        c.where_sql()
    );
    Ok(sqlx::query_as_with(sqlx::AssertSqlSafe(sql), c.args)
        .fetch_all(exec)
        .await?)
}

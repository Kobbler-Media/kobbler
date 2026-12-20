//! LocalInterpreter - regex-based fallback for when Kobload isn't available.
//!
//! Handles common patterns:
//! - TV and movies: see `video_name`
//! - Books: "Author - Title.epub", parent directory as author fallback

use super::{InterpretItem, InterpretResult, InterpreterError, MediaInterpreter, video_name};
use async_trait::async_trait;
use regex::Regex;
use std::sync::LazyLock;

#[derive(Default)]
pub struct LocalInterpreter;

impl LocalInterpreter {
    pub fn new() -> Self {
        Self
    }
}

#[async_trait]
impl MediaInterpreter for LocalInterpreter {
    async fn interpret_batch(
        &self,
        items: Vec<InterpretItem>,
    ) -> Result<Vec<InterpretResult>, InterpreterError> {
        Ok(items.iter().map(interpret_single).collect())
    }
}

fn interpret_single(item: &InterpretItem) -> InterpretResult {
    match item.media_kind.as_str() {
        "tv" => interpret_tv(item),
        "movies" | "movie" => interpret_movie(item),
        "books" | "book" => interpret_book(item),
        "audiobooks" | "audiobook" => interpret_audiobook(item),
        _ => {
            // Any unrecognized kind (including "auto") tries TV then movie.
            // Mirrors kobload's parse_release `_ =>` fallback.
            let tv_result = interpret_tv(item);
            if tv_result.success {
                return tv_result;
            }
            interpret_movie(item)
        }
    }
}

static BOOK_SUFFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\s*[\(\[].+?[\)\]]\s*$").unwrap());

fn interpret_tv(item: &InterpretItem) -> InterpretResult {
    let read = video_name::read_episode(&item.relative_path);
    let numbered = read.season.is_some() && !read.episodes.is_empty();
    let (show_name, show_year) = read.show.map(|t| (t.name, t.year)).unzip();
    InterpretResult {
        path: item.relative_path.clone(),
        success: numbered,
        error: (!numbered).then(|| "Could not parse TV episode pattern".to_string()),
        media_type: Some("tv".to_string()),
        show_name,
        season: read.season,
        episodes: read.episodes,
        show_year: show_year.flatten(),
        ..Default::default()
    }
}

fn interpret_movie(item: &InterpretItem) -> InterpretResult {
    let title = video_name::read_film(&item.relative_path);
    let error = match title {
        Some(_) => None,
        None => Some("Could not extract movie title".to_string()),
    };
    let (movie_title, movie_year) = title.map(|t| (t.name, t.year)).unzip();
    InterpretResult {
        path: item.relative_path.clone(),
        success: error.is_none(),
        error,
        media_type: Some("movie".to_string()),
        movie_title,
        movie_year: movie_year.flatten(),
        ..Default::default()
    }
}

fn interpret_book(item: &InterpretItem) -> InterpretResult {
    let path = &item.relative_path;
    let file_name = std::path::Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(path);

    let stem = std::path::Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(file_name);

    // Strip common parenthetical/bracketed suffixes like (retail), [2020]
    let cleaned = BOOK_SUFFIX.replace_all(stem, "").to_string();

    // Try "Author - Title" pattern (split on first " - ")
    if let Some((author, title)) = cleaned.split_once(" - ") {
        let author = author.trim();
        let title = title.trim();
        if !author.is_empty() && !title.is_empty() {
            return InterpretResult {
                path: path.to_string(),
                success: true,
                error: None,
                media_type: Some("book".to_string()),
                show_name: None,
                season: None,
                episodes: Vec::new(),
                episode_title: None,
                show_year: None,
                movie_title: None,
                movie_year: None,
                book_title: Some(title.to_string()),
                book_authors: vec![author.to_string()],
                raw: None,
                sidecar_ids: None,
            };
        }
    }

    // Fallback: use cleaned stem as title, parent directory as author
    let title = cleaned.trim().to_string();
    let parts: Vec<&str> = path.split('/').collect();
    let parent_author = if parts.len() >= 2 {
        let parent = parts[parts.len() - 2];
        if !parent.is_empty() && !parent.starts_with('.') {
            Some(parent.to_string())
        } else {
            None
        }
    } else {
        None
    };

    InterpretResult {
        path: path.to_string(),
        success: !title.is_empty(),
        error: if title.is_empty() {
            Some("Could not extract book title".to_string())
        } else {
            None
        },
        media_type: Some("book".to_string()),
        show_name: None,
        season: None,
        episodes: Vec::new(),
        episode_title: None,
        show_year: None,
        movie_title: None,
        movie_year: None,
        book_title: Some(title),
        book_authors: parent_author.into_iter().collect(),
        raw: None,
        sidecar_ids: None,
    }
}

fn interpret_audiobook(item: &InterpretItem) -> InterpretResult {
    // Reuse book parsing logic — audiobooks follow the same naming conventions
    let mut result = interpret_book(item);
    result.media_type = Some("audiobook".to_string());
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tv_item(path: &str) -> InterpretItem {
        InterpretItem {
            relative_path: path.to_string(),
            file_size: None,
            media_kind: "tv".to_string(),
        }
    }

    fn movie_item(path: &str) -> InterpretItem {
        InterpretItem {
            relative_path: path.to_string(),
            file_size: None,
            media_kind: "movies".to_string(),
        }
    }

    #[test]
    fn test_tv_sxxexx() {
        let result = interpret_single(&tv_item(
            "Breaking Bad/Season 01/Breaking.Bad.S01E05.720p.mkv",
        ));
        assert!(result.success);
        assert_eq!(result.show_name.as_deref(), Some("Breaking Bad"));
        assert_eq!(result.season, Some(1));
        assert_eq!(result.episodes, vec![5]);
    }

    #[test]
    fn test_tv_multi_episode() {
        let result = interpret_single(&tv_item("Show/S02E03E04.mkv"));
        assert!(result.success);
        assert_eq!(result.season, Some(2));
        assert_eq!(result.episodes, vec![3, 4]);
    }

    #[test]
    fn test_tv_nxnn() {
        let result = interpret_single(&tv_item("Seinfeld/1x05.avi"));
        assert!(result.success);
        assert_eq!(result.show_name.as_deref(), Some("Seinfeld"));
        assert_eq!(result.season, Some(1));
        assert_eq!(result.episodes, vec![5]);
    }

    #[test]
    fn episode_numbers_are_read_whole_and_resolutions_are_not_episodes() {
        for (path, season, episodes) in [
            (
                "One Piece/One.Piece.S01E1043.1080p.mkv",
                Some(1),
                vec![1043],
            ),
            ("Show/Show.S21E1000E1001.mkv", Some(21), vec![1000, 1001]),
            ("Show/Show.3x12.HDTV.mkv", Some(3), vec![12]),
            ("Show/[Group] Show - 05 [1920x1080].mkv", None, vec![5]),
        ] {
            let result = interpret_single(&tv_item(path));
            assert_eq!(result.season, season, "{path}");
            assert_eq!(result.episodes, episodes, "{path}");
        }
    }

    #[test]
    fn test_movie_with_year() {
        let result = interpret_single(&movie_item("The Matrix (1999)/The.Matrix.1999.1080p.mkv"));
        assert!(result.success);
        assert_eq!(result.movie_title.as_deref(), Some("The Matrix"));
        assert_eq!(result.movie_year, Some(1999));
    }

    #[test]
    fn test_movie_dotted() {
        let result = interpret_single(&movie_item("Inception.2010.1080p.BluRay.mkv"));
        assert!(result.success);
        assert_eq!(result.movie_title.as_deref(), Some("Inception"));
        assert_eq!(result.movie_year, Some(2010));
    }

    #[test]
    fn test_show_with_year() {
        let result = interpret_single(&tv_item("Doctor Who (2005)/Season 01/S01E01.mkv"));
        assert!(result.success);
        assert_eq!(result.show_name.as_deref(), Some("Doctor Who"));
        assert_eq!(result.show_year, Some(2005));
    }

    fn book_item(path: &str) -> InterpretItem {
        InterpretItem {
            relative_path: path.to_string(),
            file_size: None,
            media_kind: "books".to_string(),
        }
    }

    #[test]
    fn test_book_author_title() {
        let result = interpret_single(&book_item(
            "Arthur C. Clarke/2061 - Odyssey Three/Arthur C. Clarke - 2061 - Odyssey Three.epub",
        ));
        assert!(result.success);
        assert_eq!(result.book_title.as_deref(), Some("2061 - Odyssey Three"));
        assert_eq!(result.book_authors, vec!["Arthur C. Clarke"]);
    }

    #[test]
    fn test_book_title_only() {
        let result = interpret_single(&book_item("Some Book.epub"));
        assert!(result.success);
        assert_eq!(result.book_title.as_deref(), Some("Some Book"));
        assert!(result.book_authors.is_empty());
    }

    #[test]
    fn test_book_strips_suffix() {
        let result = interpret_single(&book_item("Author Name - Great Book (retail).epub"));
        assert!(result.success);
        assert_eq!(result.book_title.as_deref(), Some("Great Book"));
        assert_eq!(result.book_authors, vec!["Author Name"]);
    }

    #[test]
    fn test_book_parent_dir_author() {
        let result = interpret_single(&book_item("Brandon Sanderson/Mistborn.epub"));
        assert!(result.success);
        assert_eq!(result.book_title.as_deref(), Some("Mistborn"));
        assert_eq!(result.book_authors, vec!["Brandon Sanderson"]);
    }
}

//! Dashboard endpoint — returns recently added content across all media types.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use kobbler_acquire::activity::format_episode_label;
use serde::Serialize;
use serde_json::json;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::library::helpers::book_cover_url;
use crate::visible::{Shows, book_shelf, when};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::sections::Section;
use kobbler_db::images::{ImageMap, endpoint_url};
use kobbler_db::repositories::dashboard::{self as repo, BookShelf, recent_books};

// =============================================================================
// Error Type
// =============================================================================

pub enum AppError {
    Internal(String),
}

impl IntoResponse for AppError {
    fn into_response(self) -> axum::response::Response {
        let (status, message) = match self {
            AppError::Internal(msg) => (StatusCode::INTERNAL_SERVER_ERROR, msg),
        };
        (status, Json(json!({ "error": message }))).into_response()
    }
}

// =============================================================================
// Response Types
// =============================================================================

#[derive(Serialize)]
pub struct DashboardResponse {
    read_next: Vec<ReadNextItem>,
    recent_books: Vec<RecentBook>,
    recent_ebooks: Vec<RecentBook>,
    recent_audiobooks: Vec<RecentBook>,
    recent_movies: Vec<RecentMovie>,
    recent_tv: Vec<RecentTvEntry>,
    recent_sports: Vec<RecentTvEntry>,
}

#[derive(Serialize, Clone)]
pub struct WatchNextItem {
    media_type: String,
    media_id: String,
    title: String,
    subtitle: Option<String>,
    image_url: Option<String>,
    backdrop_url: Option<String>,
    logo_url: Option<String>,
    link: String,
    progress_percent: Option<f64>,
    position_seconds: Option<i32>,
    duration_seconds: Option<f64>,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
    is_in_library: bool,
}

impl WatchNextItem {
    pub fn library_movie_id(&self) -> Option<Uuid> {
        (self.media_type == "movie")
            .then(|| self.media_id.parse().ok())
            .flatten()
    }

    pub fn library_episode_id(&self) -> Option<Uuid> {
        (self.media_type == "episode")
            .then(|| self.media_id.parse().ok())
            .flatten()
    }
}

#[derive(Serialize)]
pub struct ReadNextItem {
    media_type: String,
    media_id: String,
    title: String,
    subtitle: Option<String>,
    image_url: Option<String>,
    link: String,
    progress_percent: Option<f64>,
    position_seconds: Option<i32>,
    duration_seconds: Option<f64>,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

#[derive(Serialize, Clone)]
pub struct RecentItem {
    item_type: String,
    id: String,
    title: String,
    subtitle: String,
    image_url: Option<String>,
    backdrop_url: Option<String>,
    link: String,
    #[serde(with = "time::serde::rfc3339")]
    added_at: OffsetDateTime,
    watched: bool,
}

#[derive(Serialize)]
pub struct RecentBook {
    id: Uuid,
    title: String,
    authors: String,
    cover_url: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    added_at: OffsetDateTime,
}

impl From<&repo::BookRow> for RecentBook {
    fn from(r: &repo::BookRow) -> Self {
        let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
        RecentBook {
            id: r.id,
            title: r.title.clone(),
            authors: parse_author_names(&r.authors),
            cover_url: book_cover_url(&images, r.id),
            added_at: r.added_at,
        }
    }
}

#[derive(Serialize)]
pub struct NextInSeries {
    /// "book" or "audiobook": which of the two to open.
    media_type: &'static str,
    id: Uuid,
    title: String,
    series_name: String,
    series_index: f64,
    cover_url: Option<String>,
}

#[derive(Serialize)]
pub struct RecentMovie {
    id: Uuid,
    title: String,
    year: Option<i32>,
    poster_url: Option<String>,
    backdrop_url: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    added_at: OffsetDateTime,
    watched: bool,
}

#[derive(Serialize)]
pub struct RecentTvEntry {
    show_id: Uuid,
    show_title: String,
    show_poster_url: Option<String>,
    show_backdrop_url: Option<String>,
    season_identifier: String,
    episode_id: Uuid,
    episode_identifier: String,
    episode_title: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    added_at: OffsetDateTime,
    watched: bool,
}

// =============================================================================
// Internal row types for sqlx
// =============================================================================

// =============================================================================
// Handler
// =============================================================================

pub async fn get_dashboard(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<DashboardResponse>, AppError> {
    let on = |section| auth.sections.has(section);
    let shelf = book_shelf(auth.sections);
    let (read_next, book_rows, ebook_rows, audiobook_rows, movie_rows, tv_rows, sport_rows) =
        tokio::try_join!(
            fetch_read_next(&state, &auth),
            when(
                shelf.is_some(),
                recent_books(&state.pool, shelf.unwrap_or(BookShelf::Any))
            ),
            when(
                on(Section::Books),
                recent_books(&state.pool, BookShelf::Ebook)
            ),
            when(
                on(Section::Audiobooks),
                recent_books(&state.pool, BookShelf::Audiobook)
            ),
            when(
                on(Section::Movies),
                repo::recent_movies(&state.pool, auth.user_id, auth.is_kids)
            ),
            when(
                on(Section::Tv),
                repo::recent_episodes(&state.pool, auth.user_id, "tv", auth.is_kids)
            ),
            when(
                on(Section::Sports),
                repo::recent_episodes(&state.pool, auth.user_id, "sport", auth.is_kids)
            ),
        )
        .map_err(|e| AppError::Internal(format!("Dashboard query failed: {e}")))?;

    let recent_books: Vec<RecentBook> = book_rows.iter().map(RecentBook::from).collect();
    let recent_ebooks: Vec<RecentBook> = ebook_rows.iter().map(RecentBook::from).collect();
    let recent_audiobooks: Vec<RecentBook> = audiobook_rows.iter().map(RecentBook::from).collect();

    let recent_movies: Vec<RecentMovie> = movie_rows
        .iter()
        .map(|r| {
            let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
            RecentMovie {
                id: r.id,
                title: r.title.clone(),
                year: r.year,
                poster_url: endpoint_url(
                    &images,
                    "poster",
                    "/api/v1/admin/movies/",
                    r.id,
                    "/poster",
                ),
                backdrop_url: endpoint_url(
                    &images,
                    "backdrop",
                    "/api/v1/admin/movies/",
                    r.id,
                    "/backdrop",
                ),
                added_at: r.added_at,
                watched: r.watched,
            }
        })
        .collect();

    let recent_tv = tv_rows
        .iter()
        .map(|r| recent_show(r, "/api/v1/admin/tv/shows/"))
        .collect();
    let recent_sports = sport_rows
        .iter()
        .map(|r| recent_show(r, LEAGUE_ART))
        .collect();

    Ok(Json(DashboardResponse {
        read_next,
        recent_books,
        recent_ebooks,
        recent_audiobooks,
        recent_movies,
        recent_tv,
        recent_sports,
    }))
}

const LEAGUE_ART: &str = "/api/v1/admin/sports/leagues/";

fn recent_show(r: &repo::EpisodeRow, art: &str) -> RecentTvEntry {
    let images: ImageMap = serde_json::from_value(r.show_images.clone()).unwrap_or_default();
    RecentTvEntry {
        show_id: r.show_id,
        show_title: r.show_title.clone(),
        show_poster_url: endpoint_url(&images, "poster", art, r.show_id, "/poster"),
        show_backdrop_url: endpoint_url(&images, "backdrop", art, r.show_id, "/backdrop"),
        season_identifier: r.season_identifier.clone(),
        episode_id: r.episode_id,
        episode_identifier: r.episode_identifier.clone(),
        episode_title: r.episode_title.clone(),
        added_at: r.added_at,
        watched: r.watched,
    }
}

// =============================================================================
// Watch Next query (in-progress video + up-next episodes)
// =============================================================================

async fn fetch_watch_next(
    state: &AppState,
    auth: &AuthUser,
) -> Result<Vec<WatchNextItem>, sqlx::Error> {
    let (pool, user_id, kids_only) = (&state.pool, auth.user_id, auth.is_kids);
    let films = auth.sections.has(Section::Movies);
    let shows = Shows::of(auth.sections);
    let (movies, episodes, watchlist_shows, watchlist_movies) = tokio::try_join!(
        when(films, repo::in_progress_movies(pool, user_id, kids_only)),
        when(
            shows.any(),
            repo::watch_next_episodes(pool, user_id, kids_only, shows.category())
        ),
        when(
            shows.any(),
            repo::watchlist_shows(pool, user_id, kids_only, shows.category())
        ),
        when(films, repo::watchlist_movies(pool, user_id, kids_only)),
    )?;

    // Merge in-progress + up-next + watchlist into WatchNextItem, sort by updated_at DESC.
    // Watchlist rows carry the day they were added, came out or arrived, so something just
    // added surfaces at the top — which is the point of asking for it.
    let mut items: Vec<WatchNextItem> = Vec::with_capacity(
        movies.len() + episodes.len() + watchlist_shows.len() + watchlist_movies.len(),
    );

    for r in &movies {
        let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
        let progress: Option<f64> = r
            .duration_seconds
            .filter(|&d| d > 0.0)
            .map(|d| (f64::from(r.position_seconds) / d * 100.0).min(100.0));
        items.push(WatchNextItem {
            media_type: "movie".into(),
            media_id: r.movie_id.to_string(),
            title: r.title.clone(),
            subtitle: r.year.map(|y: i32| y.to_string()),
            image_url: endpoint_url(
                &images,
                "poster",
                "/api/v1/admin/movies/",
                r.movie_id,
                "/poster",
            ),
            backdrop_url: endpoint_url(
                &images,
                "backdrop",
                "/api/v1/admin/movies/",
                r.movie_id,
                "/backdrop",
            ),
            logo_url: endpoint_url(
                &images,
                "logo",
                "/api/v1/admin/movies/",
                r.movie_id,
                "/logo",
            ),
            link: format!("/movies/{}", r.movie_id),
            progress_percent: progress,
            position_seconds: Some(r.position_seconds),
            duration_seconds: r.duration_seconds,
            updated_at: r.updated_at,
            is_in_library: false,
        });
    }

    for r in &episodes {
        let images: ImageMap = serde_json::from_value(r.show_images.clone()).unwrap_or_default();
        let progress: Option<f64> = r.position_seconds.and_then(|pos| {
            r.duration_seconds
                .filter(|&d| d > 0.0)
                .map(|d| (f64::from(pos) / d * 100.0).min(100.0))
        });
        let is_sport = r.content_category == "sport";
        let (media_type, link, image_base, subtitle) = if is_sport {
            (
                "event",
                format!("/sports/events/{}", r.episode_id),
                "/api/v1/admin/sports/leagues/",
                format_sport_label(
                    &r.show_title,
                    &r.season_identifier,
                    r.episode_title.as_deref(),
                ),
            )
        } else {
            (
                "episode",
                format!("/tv/episodes/{}", r.episode_id),
                "/api/v1/admin/tv/shows/",
                format_episode_label(
                    &r.season_identifier,
                    &r.episode_identifier,
                    r.episode_title.as_deref(),
                ),
            )
        };
        items.push(WatchNextItem {
            media_type: media_type.into(),
            media_id: r.episode_id.to_string(),
            title: r.show_title.clone(),
            subtitle: Some(subtitle),
            image_url: endpoint_url(&images, "poster", image_base, r.show_id, "/poster"),
            backdrop_url: endpoint_url(&images, "backdrop", image_base, r.show_id, "/backdrop"),
            logo_url: endpoint_url(&images, "logo", image_base, r.show_id, "/logo"),
            link,
            progress_percent: progress,
            position_seconds: r.position_seconds,
            duration_seconds: r.duration_seconds,
            updated_at: r.updated_at,
            is_in_library: false,
        });
    }

    // A watchlisted show the user has never started: the card points at the
    // episode they would begin on. `watchlist_shows` already excludes shows with
    // any watch history, so this cannot double up with the up-next branch above.
    for r in &watchlist_shows {
        let images: ImageMap = serde_json::from_value(r.show_images.clone()).unwrap_or_default();
        let is_sport = r.content_category == "sport";
        let (media_type, link, image_base, subtitle) = if is_sport {
            (
                "event",
                format!("/sports/events/{}", r.episode_id),
                "/api/v1/admin/sports/leagues/",
                format_sport_label(
                    &r.show_title,
                    &r.season_identifier,
                    r.episode_title.as_deref(),
                ),
            )
        } else {
            (
                "episode",
                format!("/tv/episodes/{}", r.episode_id),
                "/api/v1/admin/tv/shows/",
                format_episode_label(
                    &r.season_identifier,
                    &r.episode_identifier,
                    r.episode_title.as_deref(),
                ),
            )
        };
        items.push(WatchNextItem {
            media_type: media_type.into(),
            media_id: r.episode_id.to_string(),
            title: r.show_title.clone(),
            subtitle: Some(subtitle),
            image_url: endpoint_url(&images, "poster", image_base, r.show_id, "/poster"),
            backdrop_url: endpoint_url(&images, "backdrop", image_base, r.show_id, "/backdrop"),
            logo_url: endpoint_url(&images, "logo", image_base, r.show_id, "/logo"),
            link,
            progress_percent: None,
            position_seconds: None,
            duration_seconds: None,
            updated_at: r.surfaced_at,
            is_in_library: false,
        });
    }

    for r in &watchlist_movies {
        let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
        items.push(WatchNextItem {
            media_type: "movie".into(),
            media_id: r.movie_id.to_string(),
            title: r.title.clone(),
            subtitle: r.year.map(|y: i32| y.to_string()),
            image_url: endpoint_url(
                &images,
                "poster",
                "/api/v1/admin/movies/",
                r.movie_id,
                "/poster",
            ),
            backdrop_url: endpoint_url(
                &images,
                "backdrop",
                "/api/v1/admin/movies/",
                r.movie_id,
                "/backdrop",
            ),
            logo_url: endpoint_url(
                &images,
                "logo",
                "/api/v1/admin/movies/",
                r.movie_id,
                "/logo",
            ),
            link: format!("/movies/{}", r.movie_id),
            progress_percent: None,
            position_seconds: None,
            duration_seconds: None,
            updated_at: r.surfaced_at,
            is_in_library: false,
        });
    }

    items.sort_by_key(|b| std::cmp::Reverse(b.updated_at));
    items.truncate(20);

    let ids: Vec<Uuid> = items
        .iter()
        .filter_map(|i| i.media_id.parse().ok())
        .collect();
    let in_library = repo::titles_in_library(pool, &ids).await?;
    for item in &mut items {
        item.is_in_library = item
            .media_id
            .parse()
            .is_ok_and(|id| in_library.contains(&id));
    }

    Ok(items)
}

// =============================================================================
// Read Next query (in-progress books/audiobooks)
// =============================================================================

async fn fetch_read_next(
    state: &AppState,
    auth: &AuthUser,
) -> Result<Vec<ReadNextItem>, sqlx::Error> {
    let Some(shelf) = book_shelf(auth.sections) else {
        return Ok(Vec::new());
    };
    let books = repo::in_progress_books(&state.pool, auth.user_id, shelf).await?;

    // Filter out books with less than 2% progress (but keep books with no progress data,
    // since those were explicitly set to "reading" without a bookmark)
    let items: Vec<ReadNextItem> = books
        .into_iter()
        .filter(|b| b.progress_percent.is_none_or(|p| p >= 2.0))
        .map(|r| {
            let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
            let media_type = if r.has_audiobook && shelf != BookShelf::Ebook {
                "audiobook"
            } else {
                "book"
            };
            ReadNextItem {
                media_type: media_type.into(),
                media_id: r.book_id.to_string(),
                title: r.title.clone(),
                subtitle: Some(parse_author_names(&r.authors)),
                image_url: book_cover_url(&images, r.book_id),
                link: format!("/library/books/{}", r.book_id),
                progress_percent: r.progress_percent,
                position_seconds: None,
                duration_seconds: r.duration_seconds.map(f64::from),
                updated_at: r.updated_at,
            }
        })
        .collect();

    Ok(items)
}

/// Format a sport event label like "2026 Thailand Race" (year + event title minus league name).
pub fn format_sport_label(show_title: &str, season: &str, episode_title: Option<&str>) -> String {
    let event_title = episode_title
        .map(|t| t.strip_prefix(show_title).unwrap_or(t).trim())
        .unwrap_or("");
    if event_title.is_empty() {
        season.to_string()
    } else {
        format!("{season} {event_title}")
    }
}

/// Home's own rows, each from the sections this person sees. Those from `read_next` on are
/// only for someone without films and TV, whose Home would otherwise be empty.
#[derive(Default, Serialize)]
pub struct HomeRows {
    pub watch_next: Vec<WatchNextItem>,
    pub recently_added: Vec<RecentItem>,
    pub read_next: Vec<ReadNextItem>,
    pub next_in_series: Vec<NextInSeries>,
    pub recent_ebooks: Vec<RecentBook>,
    pub recent_audiobooks: Vec<RecentBook>,
    pub recent_sports: Vec<RecentTvEntry>,
}

pub async fn fetch_home_rows(state: &AppState, auth: &AuthUser) -> Result<HomeRows, sqlx::Error> {
    let (pool, user_id, kids_only) = (&state.pool, auth.user_id, auth.is_kids);
    let on = |section| auth.sections.has(section);
    let shelf = book_shelf(auth.sections);
    let reads = shelf.is_some();
    let bare = !auth.sections.any(&[Section::Movies, Section::Tv]);
    let any_shelf = shelf.unwrap_or(BookShelf::Any);
    let (
        watch_next,
        read_next,
        series_rows,
        book_rows,
        ebook_rows,
        audiobook_rows,
        movie_rows,
        tv_rows,
        sport_rows,
    ) = tokio::try_join!(
        fetch_watch_next(state, auth),
        when(bare, fetch_read_next(state, auth)),
        when(
            bare && reads,
            repo::next_in_series(pool, user_id, any_shelf)
        ),
        when(reads, recent_books(pool, any_shelf)),
        when(
            bare && on(Section::Books),
            recent_books(pool, BookShelf::Ebook)
        ),
        when(
            bare && on(Section::Audiobooks),
            recent_books(pool, BookShelf::Audiobook)
        ),
        when(
            on(Section::Movies),
            repo::recent_movies(pool, user_id, kids_only)
        ),
        when(
            on(Section::Tv),
            repo::recent_episodes(pool, user_id, "tv", kids_only)
        ),
        when(
            on(Section::Sports),
            repo::recent_episodes(pool, user_id, "sport", kids_only)
        ),
    )?;

    let mut listed = std::collections::HashSet::new();
    let next_in_series = series_rows
        .iter()
        .filter(|r| listed.insert(r.book_id))
        .map(|r| {
            let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
            NextInSeries {
                media_type: if r.has_ebook && on(Section::Books) {
                    "book"
                } else {
                    "audiobook"
                },
                id: r.book_id,
                title: r.title.clone(),
                series_name: r.series_name.clone(),
                series_index: r.series_index,
                cover_url: book_cover_url(&images, r.book_id),
            }
        })
        .collect();

    let mut unified: Vec<RecentItem> = Vec::new();
    for r in &book_rows {
        let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
        let authors_str = parse_author_names(&r.authors);
        unified.push(RecentItem {
            item_type: "book".into(),
            id: r.id.to_string(),
            title: r.title.clone(),
            subtitle: authors_str,
            image_url: book_cover_url(&images, r.id),
            backdrop_url: None,
            link: format!("/library/books/{}", r.id),
            added_at: r.added_at,
            watched: false,
        });
    }
    for r in &movie_rows {
        let images: ImageMap = serde_json::from_value(r.images.clone()).unwrap_or_default();
        unified.push(RecentItem {
            item_type: "movie".into(),
            id: r.id.to_string(),
            title: r.title.clone(),
            subtitle: r.year.map(|y| y.to_string()).unwrap_or_default(),
            image_url: endpoint_url(&images, "poster", "/api/v1/admin/movies/", r.id, "/poster"),
            backdrop_url: endpoint_url(
                &images,
                "backdrop",
                "/api/v1/admin/movies/",
                r.id,
                "/backdrop",
            ),
            link: format!("/movies/{}", r.id),
            added_at: r.added_at,
            watched: r.watched,
        });
    }
    for r in &tv_rows {
        let images: ImageMap = serde_json::from_value(r.show_images.clone()).unwrap_or_default();
        unified.push(RecentItem {
            item_type: "episode".into(),
            id: r.episode_id.to_string(),
            title: r.show_title.clone(),
            subtitle: format_episode_label(
                &r.season_identifier,
                &r.episode_identifier,
                r.episode_title.as_deref(),
            ),
            image_url: endpoint_url(
                &images,
                "poster",
                "/api/v1/admin/tv/shows/",
                r.show_id,
                "/poster",
            ),
            backdrop_url: endpoint_url(
                &images,
                "backdrop",
                "/api/v1/admin/tv/shows/",
                r.show_id,
                "/backdrop",
            ),
            link: format!("/tv/{}", r.show_id),
            added_at: r.added_at,
            watched: r.watched,
        });
    }
    for r in &sport_rows {
        let images: ImageMap = serde_json::from_value(r.show_images.clone()).unwrap_or_default();
        unified.push(RecentItem {
            item_type: "event".into(),
            id: r.episode_id.to_string(),
            title: r.show_title.clone(),
            subtitle: format_sport_label(
                &r.show_title,
                &r.season_identifier,
                r.episode_title.as_deref(),
            ),
            image_url: endpoint_url(
                &images,
                "poster",
                "/api/v1/admin/sports/leagues/",
                r.show_id,
                "/poster",
            ),
            backdrop_url: endpoint_url(
                &images,
                "backdrop",
                "/api/v1/admin/sports/leagues/",
                r.show_id,
                "/backdrop",
            ),
            link: format!("/sports/{}", r.show_id),
            added_at: r.added_at,
            watched: r.watched,
        });
    }
    unified.sort_by_key(|b| std::cmp::Reverse(b.added_at));
    unified.truncate(20);

    Ok(HomeRows {
        watch_next,
        recently_added: unified,
        read_next,
        next_in_series,
        recent_ebooks: ebook_rows.iter().map(RecentBook::from).collect(),
        recent_audiobooks: audiobook_rows.iter().map(RecentBook::from).collect(),
        recent_sports: sport_rows
            .iter()
            .filter(|_| bare)
            .map(|r| recent_show(r, LEAGUE_ART))
            .collect(),
    })
}

/// Parse the JSONB author array into a comma-separated string.
fn parse_author_names(authors_json: &Option<serde_json::Value>) -> String {
    #[derive(serde::Deserialize)]
    struct AuthorName {
        name: String,
    }

    let Some(val) = authors_json else {
        return String::new();
    };
    let names: Vec<AuthorName> = serde_json::from_value(val.clone()).unwrap_or_default();
    names
        .into_iter()
        .map(|a| a.name)
        .collect::<Vec<_>>()
        .join(", ")
}

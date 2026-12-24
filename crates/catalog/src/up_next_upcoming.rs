//! GET /api/v1/admin/up-next/upcoming: what Up Next will hold once it comes out.

use axum::Json;
use axum::extract::State;
use serde::Serialize;
use serde_json::Value;
use time::Date;
use uuid::Uuid;

use crate::dashboard::format_sport_label;
use crate::visible::{Shows, when};
use crate::watchlist::AppError;
use kobbler_acquire::activity::format_episode_label;
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_core::sections::Section;
use kobbler_db::images::{ImageMap, endpoint_url};
use kobbler_db::repositories::up_next_upcoming as repo;

const LIMIT: usize = 30;

#[derive(Serialize)]
pub struct UpcomingResponse {
    items: Vec<UpcomingItem>,
}

#[derive(Serialize)]
pub struct UpcomingItem {
    media_type: &'static str,
    /// The episode for TV and sport, the film itself otherwise.
    id: Uuid,
    show_id: Option<Uuid>,
    title: String,
    subtitle: Option<String>,
    image_url: Option<String>,
    backdrop_url: Option<String>,
    logo_url: Option<String>,
    #[serde(with = "kobbler_core::serde_date::date")]
    date: Date,
    link: String,
    reason: &'static str,
}

fn art(images: Value, base: &str, id: Uuid) -> [Option<String>; 3] {
    let images: ImageMap = serde_json::from_value(images).unwrap_or_default();
    [
        endpoint_url(&images, "poster", base, id, "/poster"),
        endpoint_url(&images, "backdrop", base, id, "/backdrop"),
        endpoint_url(&images, "logo", base, id, "/logo"),
    ]
}

fn episode(r: repo::UpcomingEpisodeRow) -> UpcomingItem {
    let [image_url, backdrop_url, logo_url] =
        art(r.show_images, "/api/v1/admin/tv/shows/", r.show_id);
    let title = r.episode_title.as_deref();
    let (media_type, section, subtitle) = if r.content_category == "sport" {
        let label = format_sport_label(&r.show_title, &r.season_identifier, title);
        ("sport", "/sports/events", label)
    } else {
        let label = format_episode_label(&r.season_identifier, &r.episode_identifier, title);
        ("tv", "/tv/episodes", label)
    };
    UpcomingItem {
        media_type,
        id: r.episode_id,
        show_id: Some(r.show_id),
        title: r.show_title,
        subtitle: Some(subtitle),
        image_url,
        backdrop_url,
        logo_url,
        date: r.air_date,
        link: format!("{section}/{}", r.episode_id),
        reason: if r.watching { "watching" } else { "watchlist" },
    }
}

fn movie(r: repo::UpcomingMovieRow) -> UpcomingItem {
    let [image_url, backdrop_url, logo_url] = art(r.images, "/api/v1/admin/movies/", r.movie_id);
    UpcomingItem {
        media_type: "movie",
        id: r.movie_id,
        show_id: None,
        title: r.title,
        subtitle: r.year.map(|y| y.to_string()),
        image_url,
        backdrop_url,
        logo_url,
        date: r.out_on,
        link: format!("/movies/{}", r.movie_id),
        reason: "watchlist",
    }
}

pub async fn list_upcoming(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<UpcomingResponse>, AppError> {
    let limit = LIMIT as i64;
    let shows = Shows::of(auth.sections);
    let (episodes, movies) = tokio::try_join!(
        when(
            shows.any(),
            repo::episodes(
                &state.pool,
                auth.user_id,
                auth.is_kids,
                shows.category(),
                limit
            )
        ),
        when(
            auth.sections.has(Section::Movies),
            repo::movies(&state.pool, auth.user_id, auth.is_kids, limit)
        ),
    )
    .map_err(|e| AppError::Internal(format!("Failed to list what is coming up: {e}")))?;
    let mut items: Vec<UpcomingItem> = episodes
        .into_iter()
        .map(episode)
        .chain(movies.into_iter().map(movie))
        .collect();
    items.sort_by(|a, b| a.date.cmp(&b.date).then_with(|| a.title.cmp(&b.title)));
    items.truncate(LIMIT);
    Ok(Json(UpcomingResponse { items }))
}

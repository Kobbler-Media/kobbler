//! The page of someone the library has no title of.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_db::repositories::people;
use kobbler_metadata::discover_art::art_url;
use kobbler_metadata::video_metadata::VideoProviderRegistry;
use serde_json::json;
use std::collections::HashSet;

use crate::people::provider_credits;

/// GET /api/v1/admin/discover/person/tmdb/{id}
pub async fn get(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Response {
    let refuse = |status: StatusCode, message: String| {
        (status, Json(json!({ "error": message }))).into_response()
    };
    // Credits outside the library carry no rating a Kids profile could be held to.
    if auth.is_kids {
        return refuse(
            StatusCode::NOT_FOUND,
            "Not available on a Kids profile".into(),
        );
    }
    let registry = VideoProviderRegistry::new(state.pool.clone());
    let found = tokio::try_join!(
        registry.get_person_details("tmdb", &id),
        registry.get_person_credits("tmdb", &id),
    );
    let (person, combined) = match found {
        Ok(found) => found,
        Err(e) => return refuse(StatusCode::BAD_GATEWAY, format!("TMDB error: {e}")),
    };
    let library_id = match people::id_by_tmdb(&state.pool, &id).await {
        Ok(library_id) => library_id,
        Err(e) => {
            return refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("Failed to look up the person: {e}"),
            );
        }
    };
    let mut credits = provider_credits(&state.pool, &combined, &HashSet::new()).await;
    credits.retain(|c| auth.sections.has_title(&c.media_type));
    Json(json!({
        "name": person.name,
        "library_id": library_id,
        "image_url": person.profile_url.as_deref().map(art_url),
        "bio": person.biography,
        "birth_date": person.birthday,
        "death_date": person.deathday,
        "place_of_birth": person.place_of_birth,
        "known_for_department": person.known_for_department,
        "credits": credits,
    }))
    .into_response()
}

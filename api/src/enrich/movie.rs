use crate::queue::JobError;
use crate::video_metadata::VideoProviderRegistry;
use crate::video_metadata::types::VideoCapability;
use kobbler_db::images;
use kobbler_db::images::ImageEntry;
use kobbler_db::repositories::movies;
use kobbler_db::repositories::original_language;
use kobbler_db::repositories::people;
use sqlx::PgPool;
use time::Date;
use time::macros::format_description;
use tracing::debug;
use uuid::Uuid;

/// Shared movie enrichment logic used by both the job handler and admin routes.
///
/// Fetches full TMDB details and populates metadata, cast, crew, and images.
/// When `invalidate_cache` is true, the provider cache is cleared before fetching
/// (used for manual refresh). Automatic enrichment should pass `false` to reuse
/// cached provider data.
pub async fn enrich_movie(
    pool: &PgPool,
    movie_id: Uuid,
    invalidate_cache: bool,
) -> Result<(), JobError> {
    // Resolve provider from entity identifiers
    let identifiers: serde_json::Value = sqlx::query_scalar(
        "SELECT identifiers FROM movies WHERE id = $1 AND identifiers IS NOT NULL",
    )
    .bind(movie_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| JobError::ExecutionFailed(format!("DB error: {e}")))?
    .ok_or_else(|| JobError::ExecutionFailed("Movie has no identifiers".to_string()))?;

    let registry = VideoProviderRegistry::new(pool.clone());
    let (provider_type, provider_id) = registry
        .resolve_provider_for_identifiers(&identifiers, VideoCapability::MovieDetails)
        .await
        .ok_or_else(|| {
            JobError::ExecutionFailed("No enabled provider found for movie identifiers".into())
        })?;

    if invalidate_cache {
        registry
            .invalidate_movie_cache(&provider_type, &provider_id)
            .await;
    }
    let details = registry
        .get_movie(&provider_type, &provider_id)
        .await
        .map_err(|e| {
            JobError::retryable(format!("Failed to fetch movie from {provider_type}: {e}"))
        })?;

    let release_date = details.release_date.as_deref().and_then(parse_date);

    // Build images map
    let mut img_map = images::image_map_from_media_images(&details.images, Default::default());
    if let Some(url) = details.poster_url {
        img_map.entry("poster".to_string()).or_insert(ImageEntry {
            source_url: Some(url),
            cached_at: None,
        });
    }
    if let Some(url) = details.backdrop_url {
        img_map.entry("backdrop".to_string()).or_insert(ImageEntry {
            source_url: Some(url),
            cached_at: None,
        });
    }
    if let Some(url) = details.logo_url {
        img_map.entry("logo".to_string()).or_insert(ImageEntry {
            source_url: Some(url),
            cached_at: None,
        });
    }

    // Fetch alternate titles from TMDB (not on the generic trait)
    let alternate_titles = if provider_type == "tmdb" {
        match registry
            .get_movie_alternate_titles(&provider_id, &details.title)
            .await
        {
            Ok(alts) if !alts.is_empty() => Some(alts),
            Ok(_) => None,
            Err(e) => {
                debug!("Failed to fetch movie alternate titles: {e}");
                None
            }
        }
    } else {
        None
    };

    let update = movies::MovieUpdate {
        title: Some(details.title),
        original_title: details.original_title,
        year: details.year.map(|y| y as i32),
        runtime: details.runtime.map(|r| r as i32),
        description: details.description,
        tagline: details.tagline,
        images: if img_map.is_empty() {
            None
        } else {
            Some(img_map)
        },
        identifiers: Some(serde_json::to_value(&details.identifiers).unwrap_or_default()),
        genres: Some(details.genres),
        rating: details.rating,
        rating_count: details.rating_count,
        content_rating: details.content_rating,
        release_date,
        release_dates: (!details.release_dates_by_region.is_empty())
            .then_some(details.release_dates_by_region),
        alternate_titles,
        ..Default::default()
    };

    movies::update(pool, movie_id, update)
        .await
        .map_err(|e| JobError::ExecutionFailed(format!("Failed to update movie: {e}")))?;
    if let Some(language) = details.original_language {
        original_language::set_movie(pool, movie_id, &language)
            .await
            .map_err(|e| JobError::ExecutionFailed(format!("Failed to update movie: {e}")))?;
    }

    // Upsert people and replace cast
    let mut cast_inputs = Vec::new();
    for member in &details.cast {
        let ext_id = match &member.external_id {
            Some(eid) => eid.clone(),
            None => continue,
        };
        let person_id = people::upsert_credited(
            pool,
            &provider_type,
            &ext_id,
            &member.name,
            member.profile_url.as_deref(),
        )
        .await
        .map_err(|e| JobError::ExecutionFailed(format!("Failed to upsert person: {e}")))?;

        cast_inputs.push(movies::CastInput {
            person_id,
            character_name: member.character.clone(),
            cast_order: member.order,
        });
    }
    movies::replace_cast(pool, movie_id, cast_inputs)
        .await
        .map_err(|e| JobError::ExecutionFailed(format!("Failed to replace cast: {e}")))?;

    // Upsert people and replace crew
    let mut crew_inputs = Vec::new();
    for member in &details.crew {
        let ext_id = match &member.external_id {
            Some(eid) => eid.clone(),
            None => continue,
        };
        let person_id = people::upsert_credited(
            pool,
            &provider_type,
            &ext_id,
            &member.name,
            member.profile_url.as_deref(),
        )
        .await
        .map_err(|e| JobError::ExecutionFailed(format!("Failed to upsert person: {e}")))?;

        crew_inputs.push(movies::CrewInput {
            person_id,
            department: member.department.clone(),
            job: member.job.clone(),
        });
    }
    movies::replace_crew(pool, movie_id, crew_inputs)
        .await
        .map_err(|e| JobError::ExecutionFailed(format!("Failed to replace crew: {e}")))?;

    debug!(movie_id = %movie_id, "Movie enrichment: metadata, cast, and crew updated");

    Ok(())
}

pub fn parse_date(s: &str) -> Option<Date> {
    let format = format_description!("[year]-[month]-[day]");
    Date::parse(s, &format).ok()
}

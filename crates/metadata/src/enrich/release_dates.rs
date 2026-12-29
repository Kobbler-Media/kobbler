use sqlx::PgPool;
use uuid::Uuid;

use crate::enrich::movie::parse_date;
use crate::video_metadata::types::VideoCapability;
use crate::video_metadata::{VideoProviderError, VideoProviderRegistry};
use kobbler_db::queue::JobError;
use kobbler_db::repositories::{film_releases, movies};

/// Look a film's release dates up again, leaving the rest of its metadata, which may have been
/// edited, alone.
pub async fn refresh_release_dates(pool: &PgPool, movie_id: Uuid) -> Result<(), JobError> {
    let Some(movie) = movies::get(pool, movie_id).await? else {
        return Ok(());
    };
    let registry = VideoProviderRegistry::new(pool.clone());
    if let Some((provider_type, provider_id)) = registry
        .resolve_provider_for_identifiers(&movie.identifiers, VideoCapability::MovieDetails)
        .await
    {
        registry
            .invalidate_movie_cache(&provider_type, &provider_id)
            .await;
        match registry.get_movie(&provider_type, &provider_id).await {
            Ok(details) => {
                let dates = details.release_dates_by_region;
                let update = movies::MovieUpdate {
                    release_date: details.release_date.as_deref().and_then(parse_date),
                    release_dates: (!dates.is_empty()).then_some(dates),
                    ..Default::default()
                };
                movies::update(pool, movie_id, update).await?;
            }
            Err(VideoProviderError::RateLimited) => {
                return Err(JobError::retryable("Rate limited by the metadata provider"));
            }
            Err(e) => tracing::warn!(%movie_id, error = %e, "could not refresh release dates"),
        }
    }
    film_releases::mark_dates_checked(pool, movie_id).await?;
    Ok(())
}

//! A title put on a watchlist from Discover is only known well enough to download once it has been
//! enriched, so enrichment asks for the watch that fetches it rather than leaving it to the clock.

use nats_jobs::Publisher;
use serde_json::json;
use sqlx::PgPool;
use tracing::warn;
use uuid::Uuid;

use crate::handlers::debrid_new_episode_watch::NEW_EPISODE_WATCH_JOB;
use crate::handlers::film_release_watch::FILM_RELEASE_WATCH_JOB;
use kobbler_db::queue::{JobContext, enqueue};
use kobbler_db::repositories::watchlist;

pub async fn fetch_if_listed(pool: &PgPool, nats: &Publisher, media_type: &str, media_id: Uuid) {
    match watchlist::is_listed(pool, media_type, media_id).await {
        Ok(true) => {}
        Ok(false) => return,
        Err(e) => {
            warn!(error = %e, %media_id, "could not tell whether a title is on a watchlist");
            return;
        }
    }
    let (job, entity) = if media_type == watchlist::MOVIE {
        (FILM_RELEASE_WATCH_JOB, "movie")
    } else {
        (NEW_EPISODE_WATCH_JOB, "tv_show")
    };
    let context = JobContext::for_entity(entity, media_id, "Looking for a watchlisted title");
    if let Err(e) = enqueue(pool, nats, job, json!({}), context).await {
        warn!(error = %e, %media_id, "failed to queue the watch for a watchlisted title");
    }
}

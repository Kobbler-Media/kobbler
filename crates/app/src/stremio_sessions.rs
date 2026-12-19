//! What the Stremio add-on remembers between requests.

use nats_jobs::StreamOption;
use uuid::Uuid;

/// An option id names a whole pack, so a play is cached per episode of it.
pub type PlayKey = (String, Option<(i32, i32)>);

pub struct CachedStremioRedirect {
    pub session_id: Uuid,
    pub redirect_url: String,
    pub last_accessed_at: std::time::Instant,
    pub option: StreamOption,
    pub fallbacks: Vec<StreamOption>,
}

/// The stream a listing led with, which Stremio's autoplay will play.
pub struct Lead {
    pub option: StreamOption,
    pub listed_at: std::time::Instant,
}

pub struct Watch {
    pub user_id: Uuid,
    pub stremio_id: String,
    pub warming: bool,
    pub prewarm: Option<Uuid>,
}

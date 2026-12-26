// The Kobo resources document is one `json!` literal deeper than the default allows.
#![recursion_limit = "512"]

pub mod activity;
pub mod auto_sync;
pub mod auto_want;
pub mod backup;
pub mod file_availability;
pub mod kindle_delivery;
pub mod kobload;
pub mod kobload_bridge;
pub mod kobo;
pub mod media_root_disk;
pub mod media_root_resolve;
pub mod media_root_returned;
mod media_root_sport;
pub mod notifications;
pub mod plex_sync;
pub mod sport_want;
pub mod sync_providers;
pub mod tracking;
pub mod wanted;
pub mod watch_completion;
pub mod watchdog;
pub mod watcher;

//! Admin routes module.
//!
//! This module contains all route handlers for the admin API endpoints.

pub mod audiobook;
pub mod audiobook_order;
pub mod auth;
pub mod backup;
pub mod book_cast;
pub mod book_cast_duplicates;
pub mod book_cast_edits;
pub mod book_cast_pool;
pub mod book_cast_render;
pub mod book_cast_triage;
pub mod book_cast_voices;
pub mod book_moves;
pub mod cast;
pub mod chat_logs;
pub mod chat_memory;
pub mod config;
pub mod debrid_outcomes;
pub mod devices;
pub mod diagnostics;
pub mod episode_cast;
pub mod filesystem;
pub mod for_you;
pub mod inbox;
pub mod iptv;
pub mod iptv_catchup;
pub mod iptv_now;
pub mod iptv_session;
pub mod iptv_shelves;
pub mod kindle;
pub mod library_delete;
pub mod live_follows;
pub mod livetv;
pub mod livetv_play;
pub mod livetv_recordings;
pub mod livetv_series_rules;
pub mod livetv_watch;
pub mod menu;
pub mod migration;
pub mod movie_extras;
pub mod notification_prefs;
pub mod notifications;
pub mod offline_exports;
pub mod pin_login;
pub mod plex;
pub mod progressive_stream;
pub mod proxy_logs;
pub mod reader;
pub mod reader_pack;
pub mod reading;
pub mod recents;
pub mod search;
pub mod search_wall;
pub mod sessions;
pub mod skip_segment_edit;
pub mod stremio_account;
pub mod stremio_history;
pub mod subtitle_providers;
pub mod subtitles;
pub mod tokens;
pub mod tts_cast;
pub mod users;
pub mod watch_history;

// Re-export all handlers used in the router

// Auth

// Backup

// Cast (playback tokens)

// Config

// Devices

// Chat turn logs

// Proxy Logs

// Recents (command palette frecency)

// Search

// Tokens

// Users

// Linked sessions (auth tokens)

// Downloads (Kobload proxy)

// Filesystem browsing

// Reader (web EPUB reader)

// Reading (reading status, progress, rating)

// People

// Kindle

// PIN login

// Notification preferences (the caller's own)

// Notifications

// Inbox (in-app notifications)

// Chat

// Chat identities

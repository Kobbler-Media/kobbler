//! Every endpoint this crate serves. Registering them here compiles their handlers here too,
//! rather than all in `api`.

use crate::admin;
use axum::Router;
use axum::routing::{delete, get, patch, post, put};
use kobbler_app::state::AppState;

pub fn router(state: &AppState) -> Router<AppState> {
    Router::new()
.route("/health", get(crate::health::health))
.route("/api/v1/admin/login", post(admin::auth::login))
.route("/api/v1/admin/me", get(admin::auth::me))
.route("/api/v1/admin/auth/player-token", post(admin::auth::player_token))
.route("/api/v1/admin/logout", post(admin::auth::logout))
.route("/api/v1/admin/pin-login", post(admin::pin_login::pin_login))
.route("/api/v1/admin/me/password", put(admin::auth::change_password))
.route("/api/v1/admin/me/avatar", put(admin::auth::upload_avatar).delete(admin::auth::delete_avatar))
.route("/api/v1/admin/me/display-name", put(admin::auth::update_display_name))
.route("/api/v1/admin/me/timezone", put(admin::auth::update_timezone))
.route("/api/v1/admin/me/notification-prefs", get(admin::notification_prefs::get_notification_prefs).put(admin::notification_prefs::update_notification_prefs))
.route("/api/v1/admin/me/profile-pin", put(admin::auth::set_profile_pin).delete(admin::auth::clear_profile_pin))
.route("/api/v1/admin/me/verify-pin", post(admin::auth::verify_profile_pin))
.route("/api/v1/admin/users/{user_id}/avatar", get(admin::auth::get_avatar))
.route("/api/v1/admin/up-next/dismiss", post(admin::up_next::dismiss))
// Discover (trending/popular)
.route(kobbler_metadata::discover_art::ART_ROUTE, get(crate::discover_art::serve))
.route("/api/v1/admin/discover/for-you/dismiss", post(admin::for_you::dismiss).delete(admin::for_you::undismiss))
.route("/api/v1/admin/watch-history", get(admin::watch_history::list_history))
.route("/api/v1/admin/watch-history/exclude", post(admin::watch_history::exclude))
.route("/api/v1/admin/watch-history/remove", post(admin::watch_history::remove))
.route("/api/v1/admin/users", get(admin::users::list_users).post(admin::users::create_user))
.route("/api/v1/admin/users/{user_id}", patch(admin::users::update_user).delete(admin::users::delete_user))
.route("/api/v1/admin/users/{user_id}/device-token", post(admin::users::mint_device_token))
.route("/api/v1/admin/sessions", get(admin::sessions::list_sessions))
.route("/api/v1/admin/sessions/refresh", post(admin::sessions::refresh_session))
.route("/api/v1/admin/sessions/{session_id}", delete(admin::sessions::revoke_session))
.route("/api/v1/admin/me/sync-providers", get(admin::users::get_sync_providers))
.route("/api/v1/admin/me/sync-providers/{provider_type}", put(admin::users::update_sync_provider))
.route("/api/v1/admin/devices", get(admin::devices::list_devices).post(admin::devices::create_device))
.route("/api/v1/admin/device-types", get(admin::devices::get_active_device_types))
.route("/api/v1/admin/devices/{device_id}/token", post(admin::devices::rotate_device_token))
.route("/api/v1/admin/devices/{device_id}/resync", post(admin::devices::resync_device))
.route("/api/v1/admin/devices/{device_id}", patch(admin::devices::update_device).delete(admin::devices::delete_device))
.route("/api/v1/admin/devices/{device_id}/sync-providers/{provider_type}", put(admin::devices::update_device_sync_provider))
.route("/api/v1/admin/devices/{device_id}/books", get(admin::devices::list_device_books).post(admin::devices::add_device_books))
.route("/api/v1/admin/devices/{device_id}/books/{book_id}", delete(admin::devices::remove_device_book))
.route("/api/v1/admin/devices/{device_id}/activity", get(admin::devices::get_device_activity))
.route("/api/v1/admin/ingest-tokens", get(admin::tokens::list_ingest_tokens).post(admin::tokens::create_ingest_token))
.route("/api/v1/admin/ingest-tokens/{token_id}", patch(admin::tokens::update_ingest_token).delete(admin::tokens::delete_ingest_token))
.route("/api/v1/admin/ingest-tokens/{token_id}/revoke", post(admin::tokens::revoke_ingest_token))
.route("/api/v1/admin/playback/tokens", post(admin::cast::create_playback_token))
.route("/api/v1/admin/playback/tokens/{token}", delete(admin::cast::revoke_playback_token))
.route("/api/v1/admin/books/{book_id}/remove", post(admin::devices::remove_book_entitlements))
.route("/api/v1/admin/books/{book_id}/restore", post(admin::devices::restore_book_entitlements))
// Book device sync (per-book entitlements)
.route("/api/v1/admin/books/{book_id}/devices", get(admin::devices::list_book_devices))
.route("/api/v1/admin/books/{book_id}/devices/all", post(admin::devices::add_book_all_devices))
.route("/api/v1/admin/books/{book_id}/devices/{device_id}", post(admin::devices::add_book_device).delete(admin::devices::remove_book_device))
// Web reader
.route("/api/v1/admin/books/{book_id}/file", get(admin::reader::download_book_file))
.route("/api/v1/admin/books/{book_id}/reader-pack", get(admin::reader_pack::get_reader_pack_manifest))
.route("/api/v1/admin/books/{book_id}/reader-pack/chapters/{chapter}", get(admin::reader_pack::get_reader_pack_chapter))
.route("/api/v1/admin/books/{book_id}/reader-pack/assets/{*asset}", get(admin::reader_pack::get_reader_pack_asset))
.route("/api/v1/admin/books/{book_id}/cast", get(admin::book_cast::get).post(admin::book_cast::start))
.route("/api/v1/admin/books/{book_id}/cast/chapters/{chapter}", get(admin::book_cast::chapter_lines))
.route("/api/v1/admin/books/{book_id}/cast/render", post(admin::book_cast_render::start))
.route("/api/v1/admin/books/{book_id}/cast/voices/approve-all", post(admin::book_cast_voices::approve_all))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}", patch(admin::book_cast_edits::update_character))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/auditions", get(admin::book_cast_voices::audition_lines).post(admin::book_cast_voices::audition))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/voices", post(admin::book_cast_voices::add_voice_change))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/voices/{from_chapter}", put(admin::book_cast_voices::update_voice).delete(admin::book_cast_voices::remove_voice_change))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/voices/{from_chapter}/approval", post(admin::book_cast_voices::approve).delete(admin::book_cast_voices::unapprove))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/lines", get(admin::book_cast::character_lines))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/suggest", post(admin::book_cast::suggest))
.route("/api/v1/admin/books/{book_id}/cast/text", get(admin::book_cast::text))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/merge", post(admin::book_cast_edits::merge))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/split", post(admin::book_cast_edits::split))
.route("/api/v1/admin/books/{book_id}/cast/characters/{character_id}/names/move", post(admin::book_cast_edits::move_name))
.route("/api/v1/admin/books/{book_id}/cast/speakers/attach", post(admin::book_cast_edits::attach_speaker))
.route("/api/v1/admin/books/{book_id}/cast/lines/unattributed", get(admin::book_cast::unattributed))
.route("/api/v1/admin/books/{book_id}/cast/lines/{segment_index}/{span_start}", put(admin::book_cast_edits::reassign_line))
.route("/api/v1/admin/books/{book_id}/cast/lines/{segment_index}/{span_start}/suggestions", get(admin::book_cast_triage::suggestions))
.route("/api/v1/admin/books/{book_id}/cast/lines/assign", post(admin::book_cast_triage::assign))
.route("/api/v1/admin/books/{book_id}/cast/characters", patch(admin::book_cast_triage::update_characters))
.route("/api/v1/admin/books/{book_id}/cast/duplicates", get(admin::book_cast_duplicates::list))
.route("/api/v1/admin/books/{book_id}/cast/duplicates/dismiss", post(admin::book_cast_duplicates::dismiss))
.route("/api/v1/admin/books/{book_id}/cast/pool", get(admin::book_cast_pool::get).put(admin::book_cast_pool::put))
.route("/api/v1/admin/books/{book_id}/reader-progress", get(admin::reader::get_reader_progress).post(admin::reader::save_reader_progress))
// Audiobook files
.route("/api/v1/admin/books/{book_id}/audio-files", get(admin::audiobook::list_audio_files))
.route("/api/v1/admin/books/{book_id}/audio-files/order", put(admin::audiobook_order::set_order))
// Audiobook streaming
.route("/api/v1/admin/books/{book_id}/audio/{file_id}", get(admin::audiobook::stream_audio))
.route("/api/v1/admin/books/{book_id}/audio/{file_id}/peaks", get(admin::audiobook::serve_audio_peaks))
.route("/api/v1/admin/books/{book_id}/audio/{file_id}/chapters", get(admin::audiobook::get_chapters).put(admin::audiobook::replace_file_chapters))
.route("/api/v1/admin/books/{book_id}/chapters", get(admin::audiobook::get_unified_chapters))
.route("/api/v1/admin/books/{book_id}/chapters/{chapter_id}", patch(admin::audiobook::update_single_chapter).delete(admin::audiobook::delete_single_chapter))
.route("/api/v1/admin/books/{book_id}/generate-chapters", post(admin::audiobook::generate_chapters))
.route("/api/v1/admin/books/{book_id}/probe-audio", post(admin::audiobook::probe_audio_files))
.route("/api/v1/admin/books/{book_id}/fetch-chapters", post(admin::audiobook::fetch_audnexus_chapters))
.route("/api/v1/admin/books/{book_id}/detect-chapters", post(admin::audiobook::detect_silence_chapters_endpoint))
.route("/api/v1/admin/books/{book_id}/detect-text-chapters", post(admin::audiobook::detect_text_chapters_endpoint))
.route("/api/v1/admin/books/{book_id}/audio-position", get(admin::audiobook::get_audio_position).put(admin::audiobook::save_audio_position))
// Audiobook bookmarks
.route("/api/v1/admin/books/{book_id}/bookmarks", get(admin::audiobook::list_bookmarks).post(admin::audiobook::create_bookmark))
.route("/api/v1/admin/books/{book_id}/bookmarks/{bookmark_id}", delete(admin::audiobook::delete_bookmark))
// Transcript & cross-format sync
.route("/api/v1/admin/books/{book_id}/transcript/status", get(admin::audiobook::transcript_status))
.route("/api/v1/admin/books/{book_id}/transcribe", post(admin::audiobook::transcribe_audiobook))
.route("/api/v1/admin/books/bulk-transcribe", post(admin::audiobook::bulk_transcribe))
.route("/api/v1/admin/books/transcript-backlog", get(admin::audiobook::transcript_backlog))
.route("/api/v1/admin/books/verify-library", post(admin::audiobook::verify_library))
.route("/api/v1/admin/books/bulk-chapter-detect", post(admin::audiobook::bulk_chapter_detect))
.route("/api/v1/admin/books/bulk-redetect-chapters", post(admin::audiobook::bulk_redetect_chapters))
.route("/api/v1/admin/books/bulk-ebook-extract", post(admin::audiobook::bulk_ebook_extract))
.route("/api/v1/admin/books/repair-ebooks", post(admin::audiobook::repair_ebooks))
.route("/api/v1/admin/books/repair-audiobook-chapters", post(admin::audiobook::repair_audiobook_chapters))
.route("/api/v1/admin/books/kepubify-synced", post(admin::audiobook::kepubify_synced))
.route("/api/v1/admin/books/{book_id}/extract-text", post(admin::audiobook::extract_ebook_text))
.route("/api/v1/admin/books/{book_id}/transcript/search", get(admin::audiobook::search_transcript))
.route("/api/v1/admin/books/{book_id}/sync-position", get(admin::audiobook::get_sync_position))
.route("/api/v1/admin/books/{book_id}/transcript/segments", get(admin::audiobook::get_transcript_segments))
.route("/api/v1/admin/books/{book_id}/read-along-data", get(admin::audiobook::get_read_along_data))
// TTS (text-to-speech)
.route("/api/v1/admin/tts/cast", post(admin::tts_cast::start))
.route("/api/v1/admin/tts/cast/{id}/audio", get(admin::tts_cast::audio))
.route("/api/v1/admin/tts/cast/{id}/events", get(admin::tts_cast::events))
// Reading status & rating
.route("/api/v1/admin/books/{book_id}/reading", get(admin::reading::get_reading_data).put(admin::reading::update_reading_data))
.route("/api/v1/admin/books/{book_id}/reading/log-time", post(admin::reading::log_reading_time))
.route("/api/v1/admin/books/{book_id}/move-to-media-root", post(admin::book_moves::move_book_to_media_root))
.route("/api/v1/admin/proxy-logs", get(admin::proxy_logs::list_proxy_logs).delete(admin::proxy_logs::clear_proxy_logs))
.route("/api/v1/admin/proxy-logs/export", get(admin::proxy_logs::export_proxy_logs))
.route("/api/v1/admin/proxy-logs/{log_id}/blob", get(admin::proxy_logs::download_proxy_log_blob))
.route("/api/v1/admin/uuid-resolve", get(admin::proxy_logs::resolve_uuids))
.route("/api/v1/admin/metadata-cache", delete(admin::backup::clear_metadata_cache))
.route("/api/v1/admin/metadata-write-all", post(admin::backup::metadata_write_all))
.route("/api/v1/admin/library-cleanup", post(admin::backup::trigger_library_cleanup))
.route("/api/v1/admin/config", get(admin::config::get_config).patch(admin::config::update_config))
// Backup, restore, and maintenance
.route("/api/v1/admin/backup", get(admin::backup::download_backup))
.route("/api/v1/admin/restore", post(admin::backup::restore_backup))
.route("/api/v1/admin/orphan-cleanup", post(admin::backup::trigger_orphan_cleanup))
// Recents (command palette frecency)
.route("/api/v1/admin/recents", get(admin::recents::list_recents).post(admin::recents::record_recent).delete(admin::recents::clear_recents))
// Search (command palette)
.route("/api/v1/admin/search", get(admin::search::search))
.route("/api/v1/admin/search/suggestions", get(admin::search::suggestions))
.route("/api/v1/admin/search/status", get(admin::search::search_status))
.route("/api/v1/admin/settings/search", get(admin::search::search_settings))
.route("/api/v1/admin/search/test", post(admin::search::test_connection))
.route("/api/v1/admin/search/reindex", post(admin::search::trigger_reindex))
.route("/api/v1/admin/search/sync-static", post(admin::search::sync_static))
// Chat bot webhook — unauthenticated, verified by the transport itself
.route("/api/v1/admin/chat/logs", get(admin::chat_logs::list_chat_logs))
.route("/api/v1/admin/chat/logs/{log_id}", get(admin::chat_logs::get_chat_log))
// Chat memory — Tier 3 profile facts and session summaries, owner-scoped
.route("/api/v1/admin/chat/memory", get(admin::chat_memory::get_chat_memory).delete(admin::chat_memory::forget_chat_memory))
.route("/api/v1/admin/chat/memory/users", get(admin::chat_memory::list_chat_memory_users))
.route("/api/v1/admin/chat/memory/facts", post(admin::chat_memory::create_chat_fact))
.route("/api/v1/admin/chat/memory/facts/{fact_id}", patch(admin::chat_memory::update_chat_fact).delete(admin::chat_memory::delete_chat_fact))
.route("/api/v1/admin/search/transcripts", get(admin::audiobook::search_all_transcripts))
// Migration (Sonarr/Radarr)
.route("/api/v1/admin/migration/test", post(admin::migration::test_connection))
.route("/api/v1/admin/migration/preview", post(admin::migration::preview))
.route("/api/v1/admin/migration/import", post(admin::migration::import_items))
// Dev snapshot (dev mode only)
.route("/api/v1/admin/dev/snapshot", get(admin::backup::get_dev_snapshot_status).delete(admin::backup::delete_dev_snapshot))
.route("/api/v1/admin/dev/snapshot/save", post(admin::backup::save_dev_snapshot))
// Filesystem browsing
.route("/api/v1/admin/filesystem/browse", get(admin::filesystem::browse_directories))
.route("/api/v1/admin/filesystem/detect-media-type", get(admin::filesystem::detect_media_type))
// Media roots
.route("/api/v1/admin/media-roots/{id}/inbox", get(admin::media_root_sorting::inbox))
.route("/api/v1/admin/media-roots/files/place-episodes", post(admin::media_root_sorting::place_episodes))
// Unified event stream (SSE)
.route("/api/v1/admin/events", get(crate::events::events_stream))
// Ingest queue
.route("/api/v1/admin/ingest-queue", get(crate::watcher::list_ingest_queue).post(crate::watcher::upload_book))
.route("/api/v1/admin/ingest-queue/{id}", get(crate::watcher::get_ingest_queue_item).delete(crate::watcher::delete_ingest_queue_item))
.route("/api/v1/admin/ingest-queue/{id}/approve", post(crate::watcher::approve_ingest_item))
.route("/api/v1/admin/ingest-queue/{id}/reject", post(crate::watcher::reject_ingest_item))
.route("/api/v1/admin/ingest-queue/batch-reject", post(crate::watcher::batch_reject_ingest_items))
.route("/api/v1/admin/ingest-queue/{id}/restore", post(crate::watcher::restore_ingest_item))
.route("/api/v1/admin/ingest-queue/{id}/cover", get(crate::watcher::get_ingest_queue_cover).put(crate::watcher::upload_ingest_cover))
.route("/api/v1/admin/ingest-queue/{id}/extract-metadata", post(crate::watcher::extract_metadata))
// Notification agents
.route("/api/v1/admin/notifications/types", get(admin::notifications::list_types))
.route("/api/v1/admin/notifications/agents", get(admin::notifications::list_agents).post(admin::notifications::create_agent))
.route("/api/v1/admin/notifications/agents/{id}", patch(admin::notifications::update_agent).delete(admin::notifications::delete_agent))
.route("/api/v1/admin/notifications/agents/{id}/test", post(admin::notifications::test_agent))
.route("/api/v1/admin/notifications/webpush/vapid-key", get(admin::notifications::get_vapid_key))
.route("/api/v1/admin/notifications/webpush/subscribe", post(admin::notifications::webpush_subscribe).delete(admin::notifications::webpush_unsubscribe))
// Notification inbox (in-app)
.route("/api/v1/admin/notifications/inbox", get(admin::inbox::list_inbox))
.route("/api/v1/admin/notifications/inbox/unread-count", get(admin::inbox::unread_count))
.route("/api/v1/admin/notifications/inbox/read", delete(admin::inbox::delete_read))
.route("/api/v1/admin/notifications/inbox/{id}", delete(admin::inbox::delete_notification))
.route("/api/v1/admin/notifications/inbox/{id}/read", patch(admin::inbox::mark_read))
.route("/api/v1/admin/notifications/inbox/mark-all-read", post(admin::inbox::mark_all_read))
// Subtitle providers
.route("/api/v1/admin/subtitle-providers", get(admin::subtitle_providers::list_providers))
.route("/api/v1/admin/subtitle-providers/{id}", patch(admin::subtitle_providers::update_provider))
.route("/api/v1/admin/library/bulk-delete", post(admin::library_delete::bulk_delete))
// Movies
.route("/api/v1/admin/movies/{id}/extras", get(admin::movie_extras::list))
.route("/api/v1/admin/movies/{id}/credits/import", post(admin::credits_import::import_movie_credits))
.route("/api/v1/admin/movies/{id}/subtitles/search", post(admin::subtitles::search_movie_subtitles))
.route("/api/v1/admin/movies/files/{file_id}/skip-segments", put(admin::skip_segment_edit::set_movie_file_segments))
// TV Shows
.route("/api/v1/admin/tv/shows/{id}/credits/import", post(admin::credits_import::import_show_credits))
// TV Episodes
.route("/api/v1/admin/tv/episodes/{id}/cast", get(admin::episode_cast::get_episode_cast))
.route("/api/v1/admin/tv/episodes/{id}/subtitles/search", post(admin::subtitles::search_episode_subtitles))
.route("/api/v1/admin/tv/episodes/files/{file_id}/skip-segments", put(admin::skip_segment_edit::set_episode_file_segments))
// IPTV
.route("/api/v1/admin/iptv/providers", get(admin::iptv::list_providers).post(admin::iptv::create_provider))
.route("/api/v1/admin/iptv/providers/{id}", get(admin::iptv::get_provider).patch(admin::iptv::update_provider).delete(admin::iptv::delete_provider))
.route("/api/v1/admin/iptv/providers/{id}/sync", post(admin::iptv::sync_provider))
.route("/api/v1/admin/iptv/channels", get(admin::iptv::list_channels))
.route("/api/v1/admin/iptv/channels/{id}", get(admin::iptv::get_channel).patch(admin::iptv::update_channel))
.route("/api/v1/admin/iptv/channels/{id}/icon", get(admin::iptv::get_channel_icon))
.route("/api/v1/admin/iptv/channels/{id}/epg", get(admin::iptv::get_channel_epg))
.route("/api/v1/admin/iptv/channels/{id}/sources", get(admin::iptv::get_channel_sources))
.route("/api/v1/admin/iptv/channels/merge", post(admin::iptv::merge_channels))
.route("/api/v1/admin/iptv/channels/bulk-enable", post(admin::iptv::bulk_enable_channels))
.route("/api/v1/admin/iptv/channels/cleanup", post(admin::iptv::cleanup_channels))
.route("/api/v1/admin/iptv/channels/rematch", post(admin::iptv::rematch_channels))
.route("/api/v1/admin/iptv/channels/{id}/play", get(admin::iptv::play_channel))
.route("/api/v1/admin/iptv/channels/{id}/play/{segment}", get(admin::iptv::play_segment))
.route("/api/v1/admin/iptv/channels/{id}/play.ts", get(admin::iptv::play_ts))
.route("/api/v1/admin/iptv/groups", get(admin::iptv::list_groups).post(admin::iptv::create_group))
.route("/api/v1/admin/iptv/groups/{id}", patch(admin::iptv::update_group).delete(admin::iptv::delete_group))
.route("/api/v1/admin/iptv/unmatched", get(admin::iptv::list_unmatched))
.route("/api/v1/admin/iptv/unmatched/{id}/assign", post(admin::iptv::assign_unmatched))
.route("/api/v1/admin/iptv/unmatched/{id}/create-channel", post(admin::iptv::create_channel_from_unmatched))
.route("/api/v1/admin/iptv/unmatched/{id}/dismiss", post(admin::iptv::dismiss_unmatched))
.route("/api/v1/admin/iptv/unmatched/{id}", delete(admin::iptv::delete_unmatched))
.route("/api/v1/admin/iptv/epg", get(admin::iptv::get_epg_grid))
.route("/api/v1/admin/iptv/epg/search", get(admin::iptv::search_epg))
.route("/api/v1/admin/iptv/epg/now", get(admin::iptv::get_epg_now))
.route("/api/v1/admin/iptv/epg/favourites", get(admin::iptv::get_epg_favourites))
.route("/api/v1/admin/iptv/catchup", post(admin::iptv::catchup))
.route("/api/v1/admin/iptv/recordings", get(admin::iptv::list_recordings).post(admin::iptv::create_recording))
.route("/api/v1/admin/iptv/recordings/from-epg", post(admin::iptv::record_from_epg))
.route("/api/v1/admin/iptv/recordings/{id}", delete(admin::iptv::delete_recording))
.route("/api/v1/admin/iptv/recordings/{id}/stream", get(admin::iptv::stream_recording))
.route("/api/v1/admin/iptv/series-rules", get(admin::iptv::list_series_rules).post(admin::iptv::create_series_rule))
.route("/api/v1/admin/iptv/series-rules/{id}", patch(admin::iptv::update_series_rule).delete(admin::iptv::delete_series_rule))
.route("/api/v1/admin/iptv/watches", get(admin::iptv::list_watches).post(admin::iptv::create_watch))
.route("/api/v1/admin/iptv/watches/matches", get(admin::iptv::get_watch_matches))
.route("/api/v1/admin/iptv/watches/{id}", delete(admin::iptv::delete_watch))
.route("/api/v1/admin/iptv/favourites", get(admin::iptv::list_favourites).post(admin::iptv::add_favourite))
.route("/api/v1/admin/iptv/favourites/{id}", delete(admin::iptv::remove_favourite))
.route("/api/v1/admin/iptv/favourites/reorder", post(admin::iptv::reorder_favourites))
.route("/api/v1/admin/iptv/favourites/groups", get(admin::iptv::list_favourite_groups))
.route("/api/v1/admin/iptv/favourites/groups/{id}", post(admin::iptv::add_favourite_group).delete(admin::iptv::remove_favourite_group))
.route("/api/v1/admin/iptv/history", get(admin::iptv::list_history).post(admin::iptv::record_watch))
.route("/api/v1/admin/iptv/settings", get(admin::iptv::get_settings).patch(admin::iptv::update_settings))
.route("/api/v1/admin/iptv/sessions", post(admin::iptv::create_iptv_session))
// Live TV (HDHomeRun)
.route("/api/v1/admin/diagnostics/playback", get(admin::diagnostics::list_playback_failures).post(admin::diagnostics::report_playback_failure))
.route("/api/v1/admin/livetv/tuners", get(admin::livetv::list_tuners).post(admin::livetv::add_tuner))
.route("/api/v1/admin/livetv/tuners/{id}", delete(admin::livetv::delete_tuner))
.route("/api/v1/admin/livetv/tuners/{id}/scan", post(admin::livetv::scan_tuner))
.route("/api/v1/admin/livetv/tuners/{id}/guide-sync", post(admin::livetv::guide_sync_tuner))
.route("/api/v1/admin/livetv/channels", get(admin::livetv::list_channels))
.route("/api/v1/admin/livetv/channels/bulk", post(admin::livetv::bulk_channels))
.route("/api/v1/admin/livetv/channels/{id}", patch(admin::livetv::update_channel))
.route("/api/v1/admin/livetv/guide", get(admin::livetv::get_guide))
.route("/api/v1/admin/livetv/guide/now", get(admin::livetv::get_guide_now))
.route("/api/v1/admin/livetv/guide/{id}", get(admin::livetv::get_guide_entry))
.route("/api/v1/admin/livetv/leases", get(admin::livetv_play::list_leases))
.route("/api/v1/admin/livetv/sessions", post(admin::livetv_play::create_session))
.route("/api/v1/admin/livetv/sessions/{sid}", delete(admin::livetv_play::destroy_session))
.route("/api/v1/admin/livetv/sessions/{sid}/channel", post(admin::livetv_play::switch_channel))
.route("/api/v1/admin/livetv/sessions/{sid}/heartbeat", post(admin::livetv_play::heartbeat))
.route("/api/v1/admin/livetv/sessions/{sid}/buffer", get(admin::livetv_play::buffer_status))
.route("/api/v1/admin/livetv/sessions/{sid}/record", post(admin::livetv_play::record_session))
.route("/api/v1/admin/livetv/sessions/{sid}/stream.m3u8", get(admin::livetv_play::stream_playlist))
.route("/api/v1/admin/livetv/sessions/{sid}/segments/{file}", get(admin::livetv_play::serve_segment))
.route("/api/v1/admin/livetv/sessions/{sid}/thumbnails.vtt", get(admin::livetv_play::thumbnails_vtt))
.route("/api/v1/admin/livetv/sessions/{sid}/thumbnails/{file}", get(admin::livetv_play::serve_sprite))
.route("/api/v1/admin/livetv/channels/{id}/stream.ts", get(admin::livetv_play::stream_ts))
.route("/api/v1/admin/livetv/recordings", get(admin::livetv_recordings::list_recordings).post(admin::livetv_recordings::create_recording))
.route("/api/v1/admin/livetv/recordings/{id}", get(admin::livetv_recordings::get_recording).delete(admin::livetv_recordings::delete_recording))
.route("/api/v1/admin/livetv/recordings/{id}/stop", post(admin::livetv_recordings::stop_recording))
.route("/api/v1/admin/livetv/recordings/{id}/playback", get(admin::livetv_recordings::recording_playback))
.route("/api/v1/admin/livetv/recordings/{id}/stream.m3u8", get(admin::livetv_recordings::recording_playlist))
.route("/api/v1/admin/livetv/recordings/{id}/segments/{*file}", get(admin::livetv_recordings::recording_segment))
.route("/api/v1/admin/livetv/recordings/{id}/ad-breaks", get(admin::livetv_watch::list_ad_breaks))
.route("/api/v1/admin/livetv/recordings/{id}/ad-breaks.edl", get(admin::livetv_watch::ad_breaks_edl))
.route("/api/v1/admin/livetv/recordings/{id}/ad-breaks/{break_id}", patch(admin::livetv_watch::correct_ad_break).delete(admin::livetv_watch::delete_ad_break))
.route("/api/v1/admin/livetv/watch-events", post(admin::livetv_watch::create_watch_event))
.route("/api/v1/admin/livetv/on-now", get(admin::livetv_watch::on_now))
.route("/api/v1/admin/livetv/series-rules", get(admin::livetv_series_rules::list_series_rules).post(admin::livetv_series_rules::create_series_rule))
.route("/api/v1/admin/livetv/series-rules/preview", post(admin::livetv_series_rules::preview_series_rule))
.route("/api/v1/admin/livetv/series-rules/{id}", patch(admin::livetv_series_rules::update_series_rule).delete(admin::livetv_series_rules::delete_series_rule))
// Subtitle download
.route("/api/v1/admin/subtitles/download", post(admin::subtitles::download_subtitle))
// Jobs queue
.route("/api/v1/admin/jobs", get(crate::jobs::list_jobs))
.route("/api/v1/admin/jobs/running", get(crate::jobs::running_count))
.route("/api/v1/admin/jobs/counts", get(crate::jobs::job_counts))
.route("/api/v1/admin/jobs/completed", delete(crate::jobs::delete_completed_jobs))
.route("/api/v1/admin/jobs/{job_id}", get(crate::jobs::get_job).delete(crate::jobs::delete_job))
.route("/api/v1/admin/jobs/{job_id}/retry", post(crate::jobs::retry_job))
.route("/api/v1/admin/jobs/{job_id}/cancel", post(crate::jobs::cancel_job))
.route("/api/v1/admin/jobs/concurrency", get(crate::jobs_concurrency::get_job_concurrency).put(crate::jobs_concurrency::update_job_concurrency))
.route("/api/v1/admin/system/nas-health", get(crate::jobs_concurrency::get_nas_health))
.route("/api/v1/admin/system/vision-health", get(crate::jobs_concurrency::get_vision_health))
// Sync providers
.nest("/api/v1/admin/sync", crate::sync::routes())
// Library provider (disambiguation)
.nest("/api/v1/providers/library", crate::providers::library::routes())
// Kindle
.route("/api/v1/admin/kindle/oauth-url", get(admin::kindle::get_oauth_url))
.route("/api/v1/admin/kindle/oauth-complete", post(admin::kindle::complete_oauth))
.route("/api/v1/admin/kindle/account", get(admin::kindle::get_account).delete(admin::kindle::disconnect_account))
.route("/api/v1/admin/kindle/refresh-devices", post(admin::kindle::refresh_devices))
.route("/api/v1/admin/kindle/targets/{target_id}", patch(admin::kindle::update_target))
.route("/api/v1/admin/books/{book_id}/kindle", post(admin::kindle::send_to_kindle))
.route("/api/v1/admin/books/{book_id}/kindle/deliveries", get(admin::kindle::get_book_deliveries))
// Playback / Streaming
.merge(playback_session_routes(state))
.route("/api/v1/admin/offline/exports", post(admin::offline_exports::create_export))
.route("/api/v1/admin/offline/exports/{id}", get(admin::offline_exports::get_export))
.route("/api/v1/admin/offline/exports/{id}/file", get(admin::offline_exports::download_export))
// Debrid streaming
.route("/api/v1/admin/stream/bad", post(admin::debrid_outcomes::stream_bad))
.route("/api/v1/admin/stream/{id}/outcome", post(admin::debrid_outcomes::stream_outcome))
// Stremio API key management
.route("/api/v1/admin/plex", get(admin::plex::get_status))
.route("/api/v1/admin/plex/server", put(admin::plex::connect_server).delete(admin::plex::disconnect_server))
.route("/api/v1/admin/plex/links/{user_id}", put(admin::plex::link_user).delete(admin::plex::unlink_user))
.route("/api/v1/admin/plex/sync", post(admin::plex::sync_now))
.route("/api/v1/plex/webhook/{secret}", post(crate::plex_webhook::plex_webhook))
.route("/api/v1/admin/stremio/account", get(admin::stremio_account::get_account).put(admin::stremio_account::link_account).delete(admin::stremio_account::unlink_account))
.route("/api/v1/admin/stremio/account/sync", post(admin::stremio_account::sync_account))
.route("/api/v1/admin/stremio/history", get(admin::stremio_history::list_history))
.route("/api/v1/admin/stremio/history/imports", put(admin::stremio_history::select_imports))
.route("/api/v1/admin/stremio/history/imports/{stremio_id}", delete(admin::stremio_history::deselect_import))
// Stremio addon (public-facing, auth via path key)
.route("/stremio/{api_key}/manifest.json", get(crate::stremio::manifest))
.route("/stremio/{api_key}/stream/{type}/{id}", get(crate::stremio::stream))
.route("/stremio/{api_key}/play/{option_id}", get(crate::stremio::play))
.route("/stremio/{api_key}/file/{session_id}", get(crate::stremio::stream_file))
}

/// Routes addressed to one playback session, rebuilt from its row when a restart lost it.
fn playback_session_routes(state: &AppState) -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/admin/playback/sessions/{id}/heartbeat",
            get(kobbler_app::playback::streaming::heartbeat),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/status",
            get(kobbler_app::playback::streaming::status),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/master.m3u8",
            get(kobbler_app::playback::streaming::master_playlist),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/stream.m3u8",
            get(kobbler_app::playback::streaming::stream_playlist),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/segments/{*path}",
            get(kobbler_app::playback::streaming::serve_segment),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/seek",
            post(kobbler_app::playback::streaming::seek),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/decode-error",
            post(kobbler_app::playback::streaming::decode_error),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/switch-audio",
            post(kobbler_app::playback::streaming::switch_audio),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/direct",
            get(kobbler_app::playback::streaming::direct_play),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/stream.ts",
            get(admin::progressive_stream::stream_ts),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/subtitles",
            post(kobbler_app::playback::streaming::download_subtitle_to_session),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/subtitles/{track_filename}",
            get(kobbler_app::playback::streaming::serve_subtitle),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/thumbnails.vtt",
            get(kobbler_app::playback::streaming::serve_thumbnails_vtt),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}/thumbnails/{filename}",
            get(kobbler_app::playback::streaming::serve_thumbnail_sprite),
        )
        .route_layer(axum::middleware::from_fn_with_state(
            state.clone(),
            kobbler_app::playback::session_restore::restore_on_miss,
        ))
}

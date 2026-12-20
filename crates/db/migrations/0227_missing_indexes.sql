-- Deleting a row looks for rows that refer to it. With no index that reads the whole referring
-- table, once for every row a sync or cleanup deletes.
CREATE INDEX idx_audiobook_bookmarks_book ON audiobook_bookmarks (book_id);
CREATE INDEX idx_book_ingest_source_update_target ON book_ingest_source (update_target_book_id);
CREATE INDEX idx_books_discovered_from_author ON books (discovered_from_author_id);
CREATE INDEX idx_ingest_events_book ON ingest_events (book_id);
CREATE INDEX idx_iptv_favourites_channel ON iptv_favourites (channel_id);
CREATE INDEX idx_iptv_series_rules_channel ON iptv_series_rules (channel_id);
CREATE INDEX idx_iptv_unmatched_sources_suggested ON iptv_unmatched_sources (suggested_channel_id);
CREATE INDEX idx_iptv_watch_history_channel ON iptv_watch_history (channel_id);
CREATE INDEX idx_livetv_recordings_episode ON livetv_recordings (episode_id);
CREATE INDEX idx_livetv_recordings_moved_to ON livetv_recordings (moved_to_guide_id);
CREATE INDEX idx_livetv_watch_events_guide ON livetv_watch_events (guide_id);
CREATE INDEX idx_movie_crew_person ON movie_crew (person_id);
CREATE INDEX idx_plex_sync_baselines_episode ON plex_sync_baselines (episode_id);
CREATE INDEX idx_sync_log_book ON sync_log (book_id);
CREATE INDEX idx_tv_crew_person ON tv_crew (person_id);

-- The checks for a job's recent failures, or whether it has run at all, read every finished job.
CREATE INDEX idx_job_status_type_completed ON job_status (job_type, completed_at);

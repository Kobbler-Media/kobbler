-- A watchlisted film without a library file waits off Up Next until it is downloaded, as an
-- episode does (debrid_episode_on_disk).
CREATE FUNCTION debrid_movie_on_disk(movie UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM debrid_stream_sessions s
        JOIN debrid_cache_files c ON c.file_path = s.cache_path
        WHERE s.media_type = 'movie' AND s.media_id = movie AND c.completed_at IS NOT NULL
    )
$$;

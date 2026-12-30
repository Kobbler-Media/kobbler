-- What a download's subtitle tracks say is a fact about the file, so it is kept with the
-- cache file and forgotten with it rather than read again by every session.
ALTER TABLE debrid_cache_files ADD COLUMN subtitle_tracks JSONB;

UPDATE debrid_cache_files c
SET subtitle_tracks = s.subtitle_tracks
FROM (
    SELECT DISTINCT ON (cache_path) cache_path, subtitle_tracks
    FROM debrid_stream_sessions
    WHERE cache_path IS NOT NULL AND subtitle_tracks IS NOT NULL
    ORDER BY cache_path, updated_at DESC
) s
WHERE s.cache_path = c.file_path;

ALTER TABLE debrid_stream_sessions DROP COLUMN subtitle_tracks;

-- What it takes to open a prepared stream again after the API restarts. A row lives until
-- the stream is claimed, released or left untouched.
CREATE TABLE stream_prewarms (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    request JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    touched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stream_prewarms_user ON stream_prewarms (user_id);

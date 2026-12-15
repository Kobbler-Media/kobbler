-- The session each Stremio play URL reached, so a reopen after a restart finds it again.
CREATE TABLE stremio_plays (
    option_id TEXT NOT NULL,
    stremio_id TEXT NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES debrid_stream_sessions(id) ON DELETE CASCADE,
    played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (option_id, stremio_id)
);

CREATE INDEX idx_stremio_plays_session ON stremio_plays (session_id);

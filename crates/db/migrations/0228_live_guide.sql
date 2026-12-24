-- What a provider's channel name turns out to be: 'channel', 'event', 'always_on' or 'empty'.
ALTER TABLE iptv_channels ADD COLUMN kind TEXT NOT NULL DEFAULT 'channel'
    CHECK (kind IN ('channel', 'event', 'always_on', 'empty'));
CREATE INDEX idx_iptv_channels_kind ON iptv_channels (kind) WHERE enabled AND kind <> 'channel';

-- TMDB's answer for a programme title, kept so requests never wait on a lookup. A row with
-- no tmdb_id was looked for and not found. Rebuilt by a job, so backups leave it out.
CREATE TABLE programme_titles (
    title_key TEXT PRIMARY KEY,
    media_type TEXT CHECK (media_type IN ('movie', 'tv')),
    tmdb_id INTEGER,
    title TEXT,
    popularity REAL,
    image_url TEXT,
    poster_url TEXT,
    genres TEXT[] NOT NULL DEFAULT '{}',
    art_checked_at TIMESTAMPTZ
);

-- The hue and saturation of a piece of artwork; both null when it could not be read.
CREATE TABLE art_tints (
    url TEXT PRIMARY KEY,
    hue SMALLINT,
    saturation SMALLINT,
    measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE live_follows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    term TEXT NOT NULL,
    match_mode TEXT NOT NULL CHECK (match_mode IN ('title', 'contains')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_live_follows_term ON live_follows (user_id, match_mode, lower(term));

-- Patterns have no equivalent; the ones that are only words carry over as words.
INSERT INTO live_follows (user_id, term, match_mode, created_at)
SELECT user_id, btrim(title_pattern),
       CASE match_mode WHEN 'exact' THEN 'title' ELSE 'contains' END, created_at
FROM iptv_programme_watches
WHERE enabled AND btrim(title_pattern) <> ''
  AND (match_mode <> 'regex' OR title_pattern ~ '^[[:alnum:] ]+$')
ON CONFLICT DO NOTHING;
DROP TABLE iptv_programme_watches;

-- Who has been told that something they follow can be streamed, so clearing the inbox or a
-- second download of it is not news again.
CREATE TABLE stream_ready_notices (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entity_id UUID NOT NULL,
    announced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, entity_id)
);

-- What was on disk before announcements existed is not news either.
INSERT INTO stream_ready_notices (user_id, entity_id)
SELECT u.id, e.id
FROM users u, tv_episodes e
WHERE e.air_date >= CURRENT_DATE - 14 AND debrid_episode_on_disk(e.id);

ALTER TABLE movies ADD COLUMN release_dates_checked_at TIMESTAMPTZ;

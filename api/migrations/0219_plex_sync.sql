-- The Plex Media Server whose watch state is mirrored into kobbler and back. One at most.
CREATE TABLE plex_servers (
    id UUID PRIMARY KEY,
    base_url TEXT NOT NULL,
    admin_token TEXT NOT NULL,
    machine_id TEXT NOT NULL,
    webhook_secret TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX plex_servers_singleton ON plex_servers ((TRUE));

-- plex_user_id is the plex.tv Home user; plex_account_id is the id the server and its webhooks
-- know the same person by, which is 1 for the server owner. token is that person's own server
-- token: Plex keeps watch state per token, so nothing else can read or write theirs.
CREATE TABLE plex_links (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plex_user_id BIGINT NOT NULL UNIQUE,
    plex_account_id BIGINT NOT NULL UNIQUE,
    plex_title TEXT NOT NULL,
    token TEXT NOT NULL,
    last_synced_at TIMESTAMPTZ,
    last_error TEXT,
    -- Kobbler-side changes Plex has yet to hear about: when the first and the latest were made.
    pending_since TIMESTAMPTZ,
    changed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Every path that writes watch state lands here, so none of them needs to know about Plex. The
-- sync's own writes set kobbler.plex_sync: they came from Plex and have nothing to send back.
CREATE FUNCTION plex_note_watch_change() RETURNS trigger AS $$
BEGIN
    IF current_setting('kobbler.plex_sync', true) = 'on' THEN
        RETURN NULL;
    END IF;
    UPDATE plex_links
    SET pending_since = COALESCE(pending_since, NOW()), changed_at = NOW()
    WHERE user_id = CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
    RETURN NULL;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER movie_watch_states_plex AFTER INSERT OR UPDATE OR DELETE ON movie_watch_states
    FOR EACH ROW EXECUTE FUNCTION plex_note_watch_change();
CREATE TRIGGER tv_watch_states_plex AFTER INSERT OR UPDATE OR DELETE ON tv_watch_states
    FOR EACH ROW EXECUTE FUNCTION plex_note_watch_change();

-- The state both sides last agreed on, per title. A side that differs from it has changed since,
-- which is how an unwatch on one side is told apart from a watch the other side never had.
-- Only titles with something to remember (watched or part-watched) have a row.
CREATE TABLE plex_sync_baselines (
    user_id UUID NOT NULL REFERENCES plex_links(user_id) ON DELETE CASCADE,
    movie_id UUID REFERENCES movies(id) ON DELETE CASCADE,
    episode_id UUID REFERENCES tv_episodes(id) ON DELETE CASCADE,
    watched BOOLEAN NOT NULL,
    position_seconds INTEGER,
    CHECK (num_nonnulls(movie_id, episode_id) = 1)
);

CREATE UNIQUE INDEX plex_sync_baselines_movie ON plex_sync_baselines (user_id, movie_id)
    WHERE movie_id IS NOT NULL;
CREATE UNIQUE INDEX plex_sync_baselines_episode ON plex_sync_baselines (user_id, episode_id)
    WHERE episode_id IS NOT NULL;

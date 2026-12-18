-- Everything in the library is kept fresh; the only per-title choice left is how
-- much to want (auto_want_mode). A title that was not monitored wanted nothing,
-- whatever its stored mode said.

UPDATE tv_shows SET auto_want_mode = 'none' WHERE NOT is_monitored;
ALTER TABLE tv_shows DROP COLUMN is_monitored;
ALTER TABLE tv_shows
    ADD COLUMN metadata_refreshed_at TIMESTAMPTZ,
    ADD COLUMN refresh_paused BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE tv_seasons DROP COLUMN is_monitored;

UPDATE authors SET auto_want_mode = 'none' WHERE NOT is_monitored;
ALTER TABLE authors DROP COLUMN is_monitored;
ALTER TABLE authors RENAME COLUMN monitoring_started_at TO want_since;

-- 'inherit' follows the author, whose own mapping above already decides it.
UPDATE series SET auto_want_mode = 'none' WHERE NOT is_monitored AND auto_want_mode <> 'inherit';
ALTER TABLE series DROP COLUMN is_monitored;
ALTER TABLE series RENAME COLUMN monitoring_started_at TO want_since;

UPDATE people SET auto_want_mode = 'none' WHERE NOT is_monitored;
ALTER TABLE people DROP COLUMN is_monitored;
ALTER TABLE people RENAME COLUMN monitoring_started_at TO want_since;

-- Validator for conditional revalidation of an expired provider response.
ALTER TABLE metadata_cache ADD COLUMN etag TEXT;

ALTER TABLE tmdb_titles ADD COLUMN poster_path TEXT, ADD COLUMN year INTEGER;
ALTER TABLE hardcover_titles ADD COLUMN cover_url TEXT, ADD COLUMN year INTEGER;

-- Both lists were fetched without art; the next sync is due at once.
UPDATE tmdb_title_syncs SET localized_at = NULL;
UPDATE hardcover_title_syncs SET synced_at = NULL, attempted_at = NULL;

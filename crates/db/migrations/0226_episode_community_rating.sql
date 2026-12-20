-- What the provider's own viewers think of the episode, apart from this household's ratings.
ALTER TABLE tv_episodes
    ADD COLUMN rating DOUBLE PRECISION,
    ADD COLUMN rating_count INTEGER;

-- Seasons held from before carry no ratings, and a 304 would keep them that way.
DELETE FROM metadata_cache WHERE query_key LIKE 'video_season:tmdb:%';

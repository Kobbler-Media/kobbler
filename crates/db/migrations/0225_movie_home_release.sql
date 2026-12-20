-- The day a film can first be watched at home, or its release date while no home date is listed.
-- A film long out keeps its release date: the only home date listed may be a new disc to come.
CREATE FUNCTION movie_home_release(release_dates JSONB, release_date DATE) RETURNS DATE AS $$
    SELECT CASE
        WHEN release_date < CURRENT_DATE - 365 THEN release_date
        ELSE COALESCE(
            (SELECT MIN(LEAST(r.dates->>'digital', r.dates->>'physical', r.dates->>'tv'))::date
             FROM jsonb_each(release_dates) AS r(region, dates)),
            release_date)
    END
$$ LANGUAGE sql STABLE;

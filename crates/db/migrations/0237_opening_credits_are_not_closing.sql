-- Chapters named "Opening Credits" were stored as the credits that end a title.
DELETE FROM movie_skip_segments s
USING movie_files f
WHERE f.id = s.movie_file_id AND s.source = 'chapter' AND s.segment_type = 'credits'
  AND s.start_seconds < f.duration_seconds / 2;

DELETE FROM episode_skip_segments s
USING tv_episode_files f
WHERE f.id = s.episode_file_id AND s.source = 'chapter' AND s.segment_type = 'credits'
  AND s.start_seconds < f.duration_seconds / 2;

UPDATE debrid_files f
SET skip_segments = (
    SELECT COALESCE(jsonb_agg(s ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(f.skip_segments) WITH ORDINALITY e(s, n)
    WHERE s->>'segment_type' <> 'credits' OR (s->>'start_seconds')::float8 >= c.length / 2
)
FROM (
    SELECT d.id, MAX((ch->>'end_seconds')::float8) AS length
    FROM debrid_files d, jsonb_array_elements(d.chapters) ch
    WHERE jsonb_typeof(d.chapters) = 'array'
    GROUP BY d.id
) c
WHERE c.id = f.id AND jsonb_typeof(f.skip_segments) = 'array' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(f.skip_segments) s
    WHERE s->>'segment_type' = 'credits' AND (s->>'start_seconds')::float8 < c.length / 2
);

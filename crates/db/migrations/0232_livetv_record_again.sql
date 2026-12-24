-- One booking per airing at a time. An airing whose recording has ended can be recorded
-- again beside it.
DROP INDEX idx_livetv_recordings_guide_unique;
CREATE UNIQUE INDEX idx_livetv_recordings_guide_unique ON livetv_recordings (guide_id)
    WHERE guide_id IS NOT NULL AND status IN ('scheduled', 'recording');

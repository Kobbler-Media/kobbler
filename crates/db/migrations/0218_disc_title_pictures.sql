-- Where each extra's picture sits inside its frame: an extra is framed on its own, not
-- like the film, whose picture is on movie_files.
ALTER TABLE disc_titles
    ADD COLUMN picture_x FLOAT8,
    ADD COLUMN picture_y FLOAT8,
    ADD COLUMN picture_width FLOAT8,
    ADD COLUMN picture_height FLOAT8,
    ADD COLUMN picture_checked_at TIMESTAMPTZ;

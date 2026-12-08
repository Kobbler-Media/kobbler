-- A Blu-ray image or BDMV folder is one movie file. disc_playlist is the
-- playlist that plays as the movie; NULL for every other file.
ALTER TABLE movie_files
    ADD COLUMN disc_playlist INT,
    ADD COLUMN disc_encrypted BOOLEAN NOT NULL DEFAULT FALSE;

-- The titles on a disc worth listing: the main feature and its extras.
CREATE TABLE disc_titles (
    id UUID PRIMARY KEY,
    movie_file_id UUID NOT NULL REFERENCES movie_files(id) ON DELETE CASCADE,
    playlist INT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT,
    duration_seconds FLOAT8 NOT NULL,
    UNIQUE (movie_file_id, playlist)
);

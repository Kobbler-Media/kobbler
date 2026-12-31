-- How an admin arranged the discover rows on Home. A row that is not here keeps its usual place
-- after these. `list` and `params` are set only for rows people made.
CREATE TABLE home_rows (
    id TEXT PRIMARY KEY,
    position INTEGER NOT NULL,
    hidden BOOLEAN NOT NULL DEFAULT FALSE,
    title TEXT,
    list TEXT,
    params JSONB
);

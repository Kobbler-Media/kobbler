-- Background voices the admin turned off, as pool keys ("female/older"); a
-- pooled speaker is voiced from the nearest bucket still on.
ALTER TABLE book_casts ADD COLUMN pool_off TEXT[] NOT NULL DEFAULT '{}';

-- Pairs of characters the admin said are not one person, so they are not
-- offered as duplicates again. Kept as (least, greatest).
CREATE TABLE book_cast_not_same (
    book_id UUID NOT NULL REFERENCES book_casts(book_id) ON DELETE CASCADE,
    a UUID NOT NULL REFERENCES book_cast_characters(id) ON DELETE CASCADE,
    b UUID NOT NULL REFERENCES book_cast_characters(id) ON DELETE CASCADE,
    PRIMARY KEY (book_id, a, b),
    CHECK (a < b)
);

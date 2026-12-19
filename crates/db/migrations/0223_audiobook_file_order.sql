-- Set when someone saves the play order of a book's audio files by hand. The
-- natural sort (reindex_file_order) then keeps that order, and it lapses when the
-- book's files are replaced wholesale.
ALTER TABLE books ADD COLUMN audio_order_manual BOOLEAN NOT NULL DEFAULT FALSE;

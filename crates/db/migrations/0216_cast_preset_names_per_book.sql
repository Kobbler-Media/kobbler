-- A cast preset is named after its character, and a series brings the same characters back
-- book after book; names only need to be unique among the owner's own presets and within
-- one book's cast.
ALTER TABLE user_voice_presets DROP CONSTRAINT user_voice_presets_user_id_name_key;
CREATE UNIQUE INDEX user_voice_presets_user_id_name_key ON user_voice_presets (user_id, name)
    WHERE cast_book_id IS NULL;
CREATE UNIQUE INDEX user_voice_presets_cast_book_name_key ON user_voice_presets (cast_book_id, name)
    WHERE cast_book_id IS NOT NULL;

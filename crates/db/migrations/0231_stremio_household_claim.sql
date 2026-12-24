-- Nobody can tell whose watching a shared Stremio account holds, so a profile has to claim it.
ALTER TABLE users ADD COLUMN stremio_household_is_mine BOOLEAN NOT NULL DEFAULT FALSE;

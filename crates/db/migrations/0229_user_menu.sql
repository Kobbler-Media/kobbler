-- A person's own menu: {"order": [...], "hidden": [...]}. NULL is the default menu.
ALTER TABLE users ADD COLUMN menu JSONB;

-- How titles are compared when importing: lower case; ™ ® © dropped; curly quotes, backticks and
-- acute accents made plain quotes; the dashes U+2010 to U+2015 made hyphens; a no-break space made a space;
-- runs of spaces made one. Immutable, so games_title_key_idx can index it. core/imports.ts
-- applies it to both the catalogue and the titles in a file.
CREATE OR REPLACE FUNCTION memcard_title_key(title text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN btrim(regexp_replace(
    translate(lower(title), '‘’`´“”‐‑‒–—― ™®©', '''''''''""------ '),
    '\s+', ' ', 'g'));--> statement-breakpoint
-- The index first: migrations run in one transaction, so the (instant) saves change
-- then holds its lock only for a moment, not while the index is built.
CREATE INDEX "games_title_key_idx" ON "games" USING btree (memcard_title_key("title"));--> statement-breakpoint
ALTER TABLE "saves" ADD COLUMN "imported_at" timestamp with time zone;
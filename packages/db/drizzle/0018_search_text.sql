-- How titles are matched in search (core/games.ts searchGames): lower case; common accented Latin
-- letters made plain (so "pokemon" finds Pokémon); apostrophes dropped ("clancys" finds Clancy's);
-- other punctuation and ™ ® © made spaces ("zelda breath" finds "Zelda: Breath of the Wild");
-- runs of spaces made one. Letters in other scripts are kept. normalizeSearchText() in core does
-- the same to the query; a core test keeps the two in step.
-- One translate() does the folding (characters past the end of the second list are deleted).
CREATE OR REPLACE FUNCTION memcard_search_text(title text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN btrim(regexp_replace(
    translate(lower(title),
      'áàâäãåāăąéèêëēėęěíìîïīįóòôöõøōőúùûüūůűñńçćčýÿšśžźżłđ!"#$%&()*+,-./:;<=>?@[\]^_{|}~“”–—―‐‑‒…·™®©''’‘`´',
      'aaaaaaaaaeeeeeeeeiiiiiioooooooouuuuuuunncccyysszzzld                                           '),
    '\s+', ' ', 'g'));--> statement-breakpoint
-- An earlier draft of this migration stored the folded title in a column, which rewrites the whole
-- games table (too much for a small database plan). Gone wherever it was applied; nothing elsewhere.
ALTER TABLE "games" DROP COLUMN IF EXISTS "search_text";--> statement-breakpoint
-- On the expression: only this index is added to the database, no table rewrite.
CREATE INDEX IF NOT EXISTS "games_search_trgm_idx" ON "games" USING gin (memcard_search_text("title") gin_trgm_ops);--> statement-breakpoint
-- Statistics for the new expression at once: without them the planner guesses how many titles a
-- search matches, and can walk the whole table by popularity instead of using the index.
ANALYZE "games";

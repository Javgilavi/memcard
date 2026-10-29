-- How titles are matched in search (core/games.ts searchGames): lower case; common accented Latin
-- letters made plain (so "pokemon" finds Pokémon); apostrophes dropped ("clancys" finds Clancy's);
-- other punctuation and ™ ® © made spaces ("zelda breath" finds "Zelda: Breath of the Wild");
-- runs of spaces made one. Letters in other scripts are kept. normalizeSearchText() in core does
-- the same to the query; a core test keeps the two in step.
CREATE OR REPLACE FUNCTION memcard_search_text(title text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN btrim(regexp_replace(regexp_replace(regexp_replace(
    translate(lower(title),
      'áàâäãåāăąéèêëēėęěíìîïīįóòôöõøōőúùûüūůűñńçćčýÿšśžźżłđ',
      'aaaaaaaaaeeeeeeeeiiiiiioooooooouuuuuuunncccyysszzzld'),
    '[''’‘`´]', '', 'g'),
    '[[:punct:]“”–—―‐‑‒…·™®©]', ' ', 'g'),
    '\s+', ' ', 'g'));--> statement-breakpoint
-- Stored, so search reads it instead of folding every title on every query.
ALTER TABLE "games" ADD COLUMN "search_text" text GENERATED ALWAYS AS (memcard_search_text(title)) STORED NOT NULL;--> statement-breakpoint
CREATE INDEX "games_search_trgm_idx" ON "games" USING gin ("search_text" gin_trgm_ops);

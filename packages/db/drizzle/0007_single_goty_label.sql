-- One "Game of the Year" label instead of one per year (goty-2017, goty-2018, ...).
-- Award winners keep the label; the year is already shown by the release date.
INSERT INTO "tags" ("slug", "name", "category")
SELECT 'goty', 'Game of the Year', 'award'
WHERE EXISTS (SELECT 1 FROM "tags" WHERE "slug" ~ '^goty-[0-9]{4}$')
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "game_tags" ("game_id", "tag_id")
SELECT DISTINCT gt."game_id", (SELECT "id" FROM "tags" WHERE "slug" = 'goty')
FROM "game_tags" gt
JOIN "tags" t ON t."id" = gt."tag_id"
WHERE t."slug" ~ '^goty-[0-9]{4}$'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "tags" WHERE "slug" ~ '^goty-[0-9]{4}$';

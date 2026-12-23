ALTER TABLE "connected_accounts" ADD COLUMN "playtime_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connected_accounts" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "play_sessions" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "play_sessions" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
-- Saves a first Steam sync made for a whole library are imports, like a file's: they stay out of
-- followers' feeds and the year in review. Only bare ones from the hour after connecting.
UPDATE "saves" s SET "imported_at" = s."created_at"
  FROM "connected_accounts" ca
 WHERE ca."provider" = 'steam' AND ca."user_id" = s."user_id"
   AND s."created_at" BETWEEN ca."created_at" AND ca."created_at" + interval '1 hour'
   AND s."imported_at" IS NULL AND s."finished_on" IS NULL AND s."started_on" IS NULL
   AND s."rating" IS NULL
   AND EXISTS (SELECT 1 FROM "playtime_snapshots" p
                WHERE p."user_id" = s."user_id" AND p."provider" = 'steam' AND p."game_id" = s."game_id")
   AND NOT EXISTS (SELECT 1 FROM "reviews" r WHERE r."save_id" = s."id")
   AND NOT EXISTS (SELECT 1 FROM "play_sessions" ps WHERE ps."save_id" = s."id" AND ps."source" = 'manual');--> statement-breakpoint
-- Everyone without a picture was drawn as the same invader: give each their own starting avatar.
UPDATE "users" SET "image" = 'preset:' || (ARRAY['slime','ghost','cat','robot','invader','mushroom',
    'potion','heart','star','controller','frog','skull','dragon','knight','wizard','fox','astronaut',
    'octopus'])[1 + abs(hashtext("id") % 18)]
 WHERE "image" IS NULL;

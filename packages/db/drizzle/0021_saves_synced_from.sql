ALTER TABLE "saves" ADD COLUMN "synced_from" text;--> statement-breakpoint
-- The saves a first Steam reading made: the migration before this one dated them exactly so.
UPDATE "saves" s SET "synced_from" = 'steam'
 WHERE s."imported_at" = s."created_at"
   AND EXISTS (SELECT 1 FROM "playtime_snapshots" p
                WHERE p."user_id" = s."user_id" AND p."provider" = 'steam' AND p."game_id" = s."game_id");--> statement-breakpoint
-- And those a later one made: written at the same instant as the session they were made for.
UPDATE "saves" s SET "synced_from" = ps."source"
  FROM "play_sessions" ps
 WHERE ps."save_id" = s."id" AND ps."source" <> 'manual' AND ps."created_at" = s."created_at"
   AND s."synced_from" IS NULL;--> statement-breakpoint
-- League accounts were read up to here, so the next reading goes on from it.
UPDATE "connected_accounts" SET "playtime_synced_at" = "last_synced_at"
 WHERE "provider" = 'riot' AND "status" = 'ok' AND "playtime_synced_at" IS NULL;

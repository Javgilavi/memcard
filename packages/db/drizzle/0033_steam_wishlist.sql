ALTER TABLE "connected_accounts" ADD COLUMN "wishlist_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "library_entries" ADD COLUMN "synced_from" text;
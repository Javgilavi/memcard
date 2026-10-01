CREATE TYPE "public"."account_provider" AS ENUM('steam', 'riot');--> statement-breakpoint
CREATE TABLE "connected_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"provider" "account_provider" NOT NULL,
	"external_id" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"region" text,
	"encrypted_api_key" text,
	"status" text DEFAULT 'ok' NOT NULL,
	"last_error" text,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connected_accounts_user_provider" UNIQUE("user_id","provider"),
	CONSTRAINT "connected_accounts_provider_external" UNIQUE("provider","external_id")
);
--> statement-breakpoint
CREATE TABLE "playtime_snapshots" (
	"user_id" text NOT NULL,
	"provider" "account_provider" NOT NULL,
	"external_game_id" text NOT NULL,
	"game_id" uuid,
	"minutes_total" integer NOT NULL,
	"last_played_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playtime_snapshots_user_id_provider_external_game_id_pk" PRIMARY KEY("user_id","provider","external_game_id")
);
--> statement-breakpoint
ALTER TABLE "play_sessions" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "play_sessions" ADD COLUMN "external_key" text;--> statement-breakpoint
ALTER TABLE "connected_accounts" ADD CONSTRAINT "connected_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playtime_snapshots" ADD CONSTRAINT "playtime_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playtime_snapshots" ADD CONSTRAINT "playtime_snapshots_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "play_sessions_external_idx" ON "play_sessions" USING btree ("save_id","external_key");
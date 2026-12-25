CREATE TABLE "play_timers" (
	"user_id" text PRIMARY KEY NOT NULL,
	"game_id" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"shared" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "play_timers" ADD CONSTRAINT "play_timers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "play_timers" ADD CONSTRAINT "play_timers_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;
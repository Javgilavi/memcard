CREATE TABLE "daily_challenges" (
	"day" date PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"answer" text NOT NULL,
	"aliases" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"clues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subject" text NOT NULL,
	"game_id" uuid,
	"cover_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_progress" (
	"day" date NOT NULL,
	"user_id" text NOT NULL,
	"guesses" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_progress_day_user_id_pk" PRIMARY KEY("day","user_id"),
	CONSTRAINT "daily_progress_points_range" CHECK ("daily_progress"."points" between 0 and 60),
	CONSTRAINT "daily_progress_guesses_limit" CHECK (cardinality("daily_progress"."guesses") <= 6)
);
--> statement-breakpoint
ALTER TABLE "daily_challenges" ADD CONSTRAINT "daily_challenges_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_progress" ADD CONSTRAINT "daily_progress_day_daily_challenges_day_fk" FOREIGN KEY ("day") REFERENCES "public"."daily_challenges"("day") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_progress" ADD CONSTRAINT "daily_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "daily_progress_user_day_idx" ON "daily_progress" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "daily_progress_day_points_idx" ON "daily_progress" USING btree ("day","points");
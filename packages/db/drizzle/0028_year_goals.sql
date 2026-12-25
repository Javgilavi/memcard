CREATE TABLE "year_goals" (
	"user_id" text NOT NULL,
	"year" smallint NOT NULL,
	"target" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "year_goals_user_id_year_pk" PRIMARY KEY("user_id","year"),
	CONSTRAINT "year_goals_target_positive" CHECK ("year_goals"."target" > 0)
);
--> statement-breakpoint
ALTER TABLE "year_goals" ADD CONSTRAINT "year_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
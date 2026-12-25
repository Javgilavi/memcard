CREATE TABLE "game_sales" (
	"game_id" uuid NOT NULL,
	"country" text NOT NULL,
	"price" text NOT NULL,
	"full_price" text NOT NULL,
	"discount" smallint,
	"until" timestamp with time zone,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_sales_game_id_country_pk" PRIMARY KEY("game_id","country")
);
--> statement-breakpoint
CREATE TABLE "sale_alerts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"country" text NOT NULL,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_sales" ADD CONSTRAINT "game_sales_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_alerts" ADD CONSTRAINT "sale_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
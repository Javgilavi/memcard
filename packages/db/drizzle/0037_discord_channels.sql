CREATE TABLE "discord_channels" (
	"user_id" text PRIMARY KEY NOT NULL,
	"sealed_address" text NOT NULL,
	"name" text NOT NULL,
	"gone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discord_channels" ADD CONSTRAINT "discord_channels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
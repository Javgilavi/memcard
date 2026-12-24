CREATE TABLE "user_suspensions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"moderator_id" text,
	"reason" "community_report_reason" NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"until" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "target_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "removed" jsonb;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "moderator_id" text;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "appeal" text;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "appealed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "answer" text;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "answered_by" text;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD COLUMN "undone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_suspensions" ADD CONSTRAINT "user_suspensions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_suspensions" ADD CONSTRAINT "user_suspensions_moderator_id_users_id_fk" FOREIGN KEY ("moderator_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_suspensions_user_idx" ON "user_suspensions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_suspensions_open_once" ON "user_suspensions" USING btree ("user_id") WHERE "user_suspensions"."ended_at" is null;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD CONSTRAINT "moderation_notices_moderator_id_users_id_fk" FOREIGN KEY ("moderator_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD CONSTRAINT "moderation_notices_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moderation_notices_appeals_idx" ON "moderation_notices" USING btree ("appealed_at") WHERE "moderation_notices"."appealed_at" is not null and "moderation_notices"."answered_at" is null;
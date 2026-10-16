CREATE TYPE "public"."content_report_kind" AS ENUM('review', 'shelf', 'profile');--> statement-breakpoint
CREATE TABLE "content_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" text NOT NULL,
	"kind" "content_report_kind" NOT NULL,
	"save_id" uuid,
	"list_id" uuid,
	"profile_id" text,
	"reason" "community_report_reason" NOT NULL,
	"snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_reports_one_target" CHECK (("content_reports"."kind" = 'review' and "content_reports"."save_id" is not null and "content_reports"."list_id" is null and "content_reports"."profile_id" is null)
        or ("content_reports"."kind" = 'shelf' and "content_reports"."list_id" is not null and "content_reports"."save_id" is null and "content_reports"."profile_id" is null)
        or ("content_reports"."kind" = 'profile' and "content_reports"."profile_id" is not null and "content_reports"."save_id" is null and "content_reports"."list_id" is null))
);
--> statement-breakpoint
CREATE TABLE "moderation_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"subject" text NOT NULL,
	"reason" "community_report_reason" NOT NULL,
	"title" text,
	"path" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"blocker_id" text NOT NULL,
	"blocked_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_blocker_id_blocked_id_pk" PRIMARY KEY("blocker_id","blocked_id"),
	CONSTRAINT "user_blocks_not_self" CHECK ("user_blocks"."blocker_id" <> "user_blocks"."blocked_id")
);
--> statement-breakpoint
ALTER TABLE "lists" ADD COLUMN "is_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "is_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_save_id_reviews_save_id_fk" FOREIGN KEY ("save_id") REFERENCES "public"."reviews"("save_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_profile_id_users_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_notices" ADD CONSTRAINT "moderation_notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_users_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_id_users_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "content_reports_open_idx" ON "content_reports" USING btree ("resolved_at","created_at");--> statement-breakpoint
CREATE INDEX "content_reports_reporter_idx" ON "content_reports" USING btree ("reporter_id");--> statement-breakpoint
CREATE INDEX "content_reports_save_idx" ON "content_reports" USING btree ("save_id");--> statement-breakpoint
CREATE INDEX "content_reports_list_idx" ON "content_reports" USING btree ("list_id");--> statement-breakpoint
CREATE INDEX "content_reports_profile_idx" ON "content_reports" USING btree ("profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "content_reports_open_save_once" ON "content_reports" USING btree ("reporter_id","save_id") WHERE "content_reports"."resolved_at" is null and "content_reports"."save_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "content_reports_open_list_once" ON "content_reports" USING btree ("reporter_id","list_id") WHERE "content_reports"."resolved_at" is null and "content_reports"."list_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "content_reports_open_profile_once" ON "content_reports" USING btree ("reporter_id","profile_id") WHERE "content_reports"."resolved_at" is null and "content_reports"."profile_id" is not null;--> statement-breakpoint
CREATE INDEX "moderation_notices_user_idx" ON "moderation_notices" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "user_blocks_blocked_idx" ON "user_blocks" USING btree ("blocked_id");--> statement-breakpoint
CREATE INDEX "reviews_created_idx" ON "reviews" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "saves_created_idx" ON "saves" USING btree ("created_at");
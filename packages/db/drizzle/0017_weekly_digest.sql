CREATE TABLE "email_digests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"weekly" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_digests" ADD CONSTRAINT "email_digests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_digests_due_idx" ON "email_digests" USING btree ("weekly","checked_at");--> statement-breakpoint
CREATE INDEX "email_digests_sent_idx" ON "email_digests" USING btree ("sent_at");
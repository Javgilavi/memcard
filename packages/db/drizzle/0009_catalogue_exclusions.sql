CREATE TABLE "catalogue_exclusions" (
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalogue_exclusions_provider_external_id_pk" PRIMARY KEY("provider","external_id")
);

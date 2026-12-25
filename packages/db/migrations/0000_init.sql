CREATE TYPE "public"."sample_category" AS ENUM('kick', 'snare', 'clap', 'hat', 'cymbal', 'tom', 'percussion', 'other');--> statement-breakpoint
CREATE TYPE "public"."sample_status" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "samples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text,
	"name" text NOT NULL,
	"category" "sample_category" DEFAULT 'other' NOT NULL,
	"status" "sample_status" DEFAULT 'pending' NOT NULL,
	"file_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"duration_ms" integer,
	"peaks" real[] DEFAULT '{}'::real[] NOT NULL,
	"embedding" vector(512),
	"failure_reason" text,
	"creator" text,
	"license" text,
	"source_url" text,
	"source_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	CONSTRAINT "samples_file_key_unique" UNIQUE("file_key"),
	CONSTRAINT "samples_source_id_unique" UNIQUE("source_id"),
	CONSTRAINT "samples_ready_has_embedding" CHECK ("samples"."status" <> 'ready' or "samples"."embedding" is not null),
	CONSTRAINT "samples_upload_expires" CHECK (("samples"."owner_id" is null) = ("samples"."expires_at" is null))
);
--> statement-breakpoint
CREATE INDEX "samples_owner_idx" ON "samples" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "samples_expires_idx" ON "samples" USING btree ("expires_at") WHERE "samples"."expires_at" is not null;
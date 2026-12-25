ALTER TYPE "public"."moderation_kind" ADD VALUE 'remove_member';--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL;
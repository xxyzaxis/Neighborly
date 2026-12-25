ALTER TABLE "former_members" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "invitation_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "media" m SET "scope" = 'community', "scope_id" = NULL WHERE m."scope" = 'public' AND m."id"::text IN (SELECT "image" FROM "user" WHERE "image" IS NOT NULL);

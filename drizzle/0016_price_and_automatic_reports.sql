ALTER TABLE "reports" ADD COLUMN "is_automatic" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "paid_cents" integer;--> statement-breakpoint
WITH "moved" AS (
	SELECT DISTINCT "target_id" FROM "audit_logs" WHERE "action" = 'business.updated' AND "target_type" = 'business' AND "data" -> 'Fields' ? 'PlaceId'
), "homes" AS (
	SELECT b."id", COALESCE(
		(SELECT p."place_id" FROM "profiles" p WHERE p."user_id" = b."owner_id"),
		(SELECT c."place_id" FROM "memberships" m JOIN "communities" c ON c."id" = m."community_id" WHERE m."user_id" = b."owner_id" AND m."status" = 'active' AND c."deleted_at" IS NULL AND c."place_id" IS NOT NULL ORDER BY m."created_at" LIMIT 1),
		(SELECT p."place_id" FROM "profiles" p WHERE p."user_id" = b."added_by")
	) AS "place_id"
	FROM "businesses" b JOIN "moved" ON "moved"."target_id" = b."id"::text
)
UPDATE "businesses" b SET "place_id" = h."place_id" FROM "homes" h WHERE h."id" = b."id" AND (b."lat" IS NULL OR h."place_id" IS NULL);

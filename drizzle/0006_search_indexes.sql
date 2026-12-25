CREATE OR REPLACE FUNCTION public.fold(text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, $1)) $$;--> statement-breakpoint
DROP INDEX "posts_trgm";--> statement-breakpoint
CREATE INDEX "businesses_search" ON "businesses" USING gin (fold("name" || ' ' || "description") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "communities_search" ON "communities" USING gin (fold("name" || ' ' || "description") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "events_search" ON "events" USING gin (fold("title" || ' ' || "description" || ' ' || "venue") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "help_search" ON "help_requests" USING gin (fold("title" || ' ' || "description") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "listings_search" ON "listings" USING gin (fold("title" || ' ' || "description") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "posts_highlights" ON "posts" USING btree ("community_id","publish_at" DESC NULLS LAST) WHERE "posts"."pinned_at" is not null or "posts"."priority" <> 'normal';--> statement-breakpoint
CREATE INDEX "posts_search" ON "posts" USING gin (fold("title" || ' ' || "body") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "user_search" ON "user" USING gin (fold("name") gin_trgm_ops);
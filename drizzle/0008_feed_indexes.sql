ALTER FUNCTION public.fold(text) COST 400;--> statement-breakpoint
CREATE INDEX "posts_official" ON "posts" USING btree ("community_id","publish_at" DESC NULLS LAST) WHERE "posts"."is_official";
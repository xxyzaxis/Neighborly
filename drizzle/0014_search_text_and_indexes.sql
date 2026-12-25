ALTER TABLE "email_outbox" ADD COLUMN "priority" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
UPDATE "email_outbox" SET "priority" = CASE WHEN "unsubscribe_url" IS NULL THEN 0 ELSE 3 END WHERE "sent_at" IS NULL AND ("unsubscribe_url" IS NULL OR "unsubscribe_url" LIKE '%t=digest%');--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "search_text" text, ADD COLUMN "search_title" text;--> statement-breakpoint
CREATE FUNCTION public.posts_fill_search() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.search_text := public.fold(NEW.title || ' ' || NEW.body); NEW.search_title := public.fold(NEW.title); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER "posts_fill_search" BEFORE INSERT OR UPDATE OF title, body ON "posts" FOR EACH ROW EXECUTE FUNCTION public.posts_fill_search();--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "search_text" text, ADD COLUMN "search_title" text;--> statement-breakpoint
CREATE FUNCTION public.events_fill_search() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.search_text := public.fold(NEW.title || ' ' || NEW.description || ' ' || NEW.venue); NEW.search_title := public.fold(NEW.title); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER "events_fill_search" BEFORE INSERT OR UPDATE OF title, description, venue ON "events" FOR EACH ROW EXECUTE FUNCTION public.events_fill_search();--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "search_text" text, ADD COLUMN "search_title" text;--> statement-breakpoint
CREATE FUNCTION public.listings_fill_search() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.search_text := public.fold(NEW.title || ' ' || NEW.description); NEW.search_title := public.fold(NEW.title); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER "listings_fill_search" BEFORE INSERT OR UPDATE OF title, description ON "listings" FOR EACH ROW EXECUTE FUNCTION public.listings_fill_search();--> statement-breakpoint
ALTER TABLE "help_requests" ADD COLUMN "search_text" text, ADD COLUMN "search_title" text;--> statement-breakpoint
CREATE FUNCTION public.help_requests_fill_search() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.search_text := public.fold(NEW.title || ' ' || NEW.description); NEW.search_title := public.fold(NEW.title); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER "help_requests_fill_search" BEFORE INSERT OR UPDATE OF title, description ON "help_requests" FOR EACH ROW EXECUTE FUNCTION public.help_requests_fill_search();--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "search_text" text, ADD COLUMN "search_title" text;--> statement-breakpoint
CREATE FUNCTION public.businesses_fill_search() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.search_text := public.fold(NEW.name || ' ' || NEW.description); NEW.search_title := public.fold(NEW.name); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER "businesses_fill_search" BEFORE INSERT OR UPDATE OF name, description ON "businesses" FOR EACH ROW EXECUTE FUNCTION public.businesses_fill_search();--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "search_text" text, ADD COLUMN "search_title" text;--> statement-breakpoint
CREATE FUNCTION public.communities_fill_search() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.search_text := public.fold(NEW.name || ' ' || NEW.description); NEW.search_title := public.fold(NEW.name); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER "communities_fill_search" BEFORE INSERT OR UPDATE OF name, description ON "communities" FOR EACH ROW EXECUTE FUNCTION public.communities_fill_search();
CREATE TABLE "business_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"requested_by" text,
	"old_name" text NOT NULL,
	"old_category" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"is_flagged" boolean DEFAULT false NOT NULL,
	"status" "request_status" DEFAULT 'pending' NOT NULL,
	"decision_note" text DEFAULT '' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hidden_business_news" (
	"business_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "hidden_business_news_user_id_business_id_pk" PRIMARY KEY("user_id","business_id")
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "hour_exceptions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "shown_name" text;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "shown_category" text;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "shown_media_id" uuid;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_changes" ADD CONSTRAINT "business_changes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_changes" ADD CONSTRAINT "business_changes_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_changes" ADD CONSTRAINT "business_changes_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hidden_business_news" ADD CONSTRAINT "hidden_business_news_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hidden_business_news" ADD CONSTRAINT "hidden_business_news_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_changes_status_created_at_index" ON "business_changes" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "business_changes_one_pending" ON "business_changes" USING btree ("business_id") WHERE "business_changes"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_shown_media_id_media_id_fk" FOREIGN KEY ("shown_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
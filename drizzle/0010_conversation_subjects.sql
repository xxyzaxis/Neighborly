UPDATE "conversations" SET "pair_key" = "pair_key" || CASE
	WHEN "listing_id" IS NOT NULL THEN ':ListingId:' || "listing_id"
	WHEN "event_id" IS NOT NULL THEN ':EventId:' || "event_id"
	WHEN "help_request_id" IS NOT NULL THEN ':HelpRequestId:' || "help_request_id"
	ELSE ':BusinessId:' || "business_id" END
WHERE num_nonnulls("listing_id", "event_id", "help_request_id", "business_id") > 0 AND "pair_key" !~ ':(ListingId|EventId|HelpRequestId|BusinessId):';

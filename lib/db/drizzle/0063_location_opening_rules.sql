CREATE TABLE "location_opening_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"location_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"through_date" date NOT NULL,
	"kind" text NOT NULL,
	"opens" text,
	"closes" text,
	CONSTRAINT "location_opening_rules_valid_range" CHECK ("location_opening_rules"."through_date" - "location_opening_rules"."from_date" between 0 and 365),
	CONSTRAINT "location_opening_rules_valid_hours" CHECK ((
    "location_opening_rules"."kind" = 'closed' and "location_opening_rules"."opens" is null and "location_opening_rules"."closes" is null
  ) or (
    "location_opening_rules"."kind" = 'special' and "location_opening_rules"."opens" is not null and "location_opening_rules"."closes" is not null
    and "location_opening_rules"."opens" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and "location_opening_rules"."closes" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "location_opening_rules"."opens" < "location_opening_rules"."closes"
  ))
);
--> statement-breakpoint
ALTER TABLE "location_opening_rules" ADD CONSTRAINT "location_opening_rules_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "location_opening_rules_range_idx" ON "location_opening_rules" USING btree ("location_id","from_date","through_date");
CREATE TABLE "booking_bundles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"location_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"items" jsonb NOT NULL,
	"price_cents" integer NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	CONSTRAINT "booking_bundle_price" CHECK ("booking_bundles"."price_cents" between 1 and 10000000),
	CONSTRAINT "booking_bundle_items" CHECK (jsonb_typeof("booking_bundles"."items") = 'array' and jsonb_array_length("booking_bundles"."items") between 2 and 8)
);
--> statement-breakpoint
ALTER TABLE "booking_bundles" ADD CONSTRAINT "booking_bundles_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_bundles_location_idx" ON "booking_bundles" USING btree ("location_id","id");
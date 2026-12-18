CREATE TABLE "ancillary_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"location_id" uuid NOT NULL,
	"booking_id" uuid,
	"voucher_id" uuid,
	"actor_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"method" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ancillary_receipts_booking_id_unique" UNIQUE("booking_id"),
	CONSTRAINT "ancillary_receipts_voucher_id_unique" UNIQUE("voucher_id"),
	CONSTRAINT "ancillary_receipt_source" CHECK (num_nonnulls("ancillary_receipts"."booking_id", "ancillary_receipts"."voucher_id") = 1),
	CONSTRAINT "ancillary_receipt_positive" CHECK ("ancillary_receipts"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "ancillary_receipts" ADD CONSTRAINT "ancillary_receipts_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ancillary_receipts" ADD CONSTRAINT "ancillary_receipts_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ancillary_receipts" ADD CONSTRAINT "ancillary_receipts_voucher_id_pos_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."pos_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ancillary_receipts" ADD CONSTRAINT "ancillary_receipts_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ancillary_receipts_location_date_idx" ON "ancillary_receipts" USING btree ("location_id","created_at");
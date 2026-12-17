CREATE TABLE "booking_voucher_credits" (
	"booking_id" uuid PRIMARY KEY NOT NULL,
	"voucher_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_voucher_credit_positive" CHECK ("booking_voucher_credits"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "booking_voucher_credits" ADD CONSTRAINT "booking_voucher_credits_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_voucher_credits" ADD CONSTRAINT "booking_voucher_credits_voucher_id_pos_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."pos_vouchers"("id") ON DELETE no action ON UPDATE no action;
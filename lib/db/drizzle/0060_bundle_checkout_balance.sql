ALTER TABLE "bookings" ADD COLUMN "bundle_checkout" jsonb;--> statement-breakpoint
ALTER TABLE "pos_vouchers" ADD COLUMN "remaining_cents" integer;--> statement-breakpoint
ALTER TABLE "pos_vouchers" ADD CONSTRAINT "pos_voucher_remaining" CHECK ("pos_vouchers"."remaining_cents" is null or
    ("pos_vouchers"."is_gift" and "pos_vouchers"."remaining_cents" between 0 and "pos_vouchers"."discount_cents"));
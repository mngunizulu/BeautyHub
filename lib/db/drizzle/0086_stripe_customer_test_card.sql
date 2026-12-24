ALTER TABLE "payment_provider_references" ADD COLUMN "provider_method_id" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "no_show_authorization" jsonb;
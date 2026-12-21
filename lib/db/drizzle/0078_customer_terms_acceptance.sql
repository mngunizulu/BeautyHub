ALTER TABLE "users" ADD COLUMN "customer_terms_version" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "customer_terms_accepted_at" timestamp with time zone;
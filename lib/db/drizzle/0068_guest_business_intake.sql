ALTER TABLE "business_applications" ADD COLUMN "tracking_hash" text;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "tracking_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "agreement_version" text;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "agreement_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_tracking_hash_unique" UNIQUE("tracking_hash");
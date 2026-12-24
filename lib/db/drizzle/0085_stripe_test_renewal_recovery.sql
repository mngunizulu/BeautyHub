ALTER TABLE "business_test_renewals" ADD COLUMN "retry_token" uuid;--> statement-breakpoint
ALTER TABLE "business_test_renewals" ADD COLUMN "recovery_session_id" text;--> statement-breakpoint
ALTER TABLE "business_test_renewals" ADD CONSTRAINT "business_test_renewals_retry_token_unique" UNIQUE("retry_token");--> statement-breakpoint
ALTER TABLE "business_test_renewals" ADD CONSTRAINT "business_test_renewals_recovery_session_id_unique" UNIQUE("recovery_session_id");
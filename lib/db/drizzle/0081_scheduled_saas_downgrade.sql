ALTER TABLE "locations" ADD COLUMN "new_bookings_blocked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "saas_changes" ADD COLUMN "effective_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "saas_changes" ADD COLUMN "excluded_location_ids" uuid[];--> statement-breakpoint
ALTER TABLE "saas_subscriptions" ADD COLUMN "pending_plan_code" text;--> statement-breakpoint
ALTER TABLE "saas_subscriptions" ADD CONSTRAINT "saas_subscriptions_pending_plan_code_saas_plans_code_fk" FOREIGN KEY ("pending_plan_code") REFERENCES "public"."saas_plans"("code") ON DELETE no action ON UPDATE no action;
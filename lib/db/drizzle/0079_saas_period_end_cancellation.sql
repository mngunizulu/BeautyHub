ALTER TABLE "saas_changes" ADD COLUMN "feedback" text;--> statement-breakpoint
ALTER TABLE "saas_subscriptions" ADD COLUMN "cancel_at_period_end" boolean DEFAULT false NOT NULL;
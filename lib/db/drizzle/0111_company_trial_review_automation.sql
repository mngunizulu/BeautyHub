CREATE TABLE "company_trial_key" (
  "id" text PRIMARY KEY CONSTRAINT "company_trial_key_singleton" CHECK ("id" = 'active'),
  "secret" text NOT NULL CONSTRAINT "company_trial_key_format" CHECK ("secret" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE INDEX "company_trial_verification_company_idx" ON "company_trial_verifications" ("company_id");
--> statement-breakpoint
CREATE INDEX "platform_business_demo_history_idx" ON "platform_business_audit" ("organization_id", "created_at") WHERE "action" = 'demo_granted';

CREATE TABLE "business_test_renewals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text NOT NULL,
	"provider_intent_id" text,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_test_renewals_provider_intent_id_unique" UNIQUE("provider_intent_id"),
	CONSTRAINT "business_test_renewal_period_unique" UNIQUE("organization_id","due_at")
);
--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD COLUMN "renewal_stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD COLUMN "renewal_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_test_renewals" ADD CONSTRAINT "business_test_renewals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_test_renewals" ADD CONSTRAINT "business_test_renewals_payment_id_business_application_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."business_application_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_test_renewal_due_idx" ON "business_test_renewals" USING btree ("status","next_check_at");
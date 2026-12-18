CREATE TABLE "business_application_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"business_user_id" uuid,
	"approved_by" uuid,
	"plan_code" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"method" text NOT NULL,
	"status" text DEFAULT 'setup' NOT NULL,
	"provider_customer_id" text,
	"provider_method_id" text,
	"provider_intent_id" text,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_attempt_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone,
	CONSTRAINT "business_application_payments_application_id_unique" UNIQUE("application_id"),
	CONSTRAINT "business_application_payments_provider_intent_id_unique" UNIQUE("provider_intent_id")
);
--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD CONSTRAINT "business_application_payments_application_id_business_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."business_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD CONSTRAINT "business_application_payments_business_user_id_users_id_fk" FOREIGN KEY ("business_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD CONSTRAINT "business_application_payments_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD CONSTRAINT "business_application_payments_plan_code_saas_plans_code_fk" FOREIGN KEY ("plan_code") REFERENCES "public"."saas_plans"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_application_payments_jobs_idx" ON "business_application_payments" USING btree ("status","next_attempt_at");
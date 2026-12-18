CREATE TABLE "company_trial_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fingerprint" text NOT NULL,
	"history_reviewed" boolean DEFAULT false NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "company_trial_identities_fingerprint_unique" UNIQUE("fingerprint"),
	CONSTRAINT "company_trial_fingerprint_format" CHECK ("company_trial_identities"."fingerprint" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "company_trial_verifications" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"evidence_type" text NOT NULL,
	CONSTRAINT "company_trial_evidence_type" CHECK ("company_trial_verifications"."evidence_type" in ('register', 'name_address'))
);
--> statement-breakpoint
ALTER TABLE "company_trial_verifications" ADD CONSTRAINT "company_trial_verifications_application_id_business_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."business_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_trial_verifications" ADD CONSTRAINT "company_trial_verifications_company_id_company_trial_identities_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company_trial_identities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_trial_verifications" ADD CONSTRAINT "company_trial_verifications_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
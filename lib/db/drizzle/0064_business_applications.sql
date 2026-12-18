CREATE TABLE "business_application_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "business_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"applicant_id" uuid,
	"business_user_id" uuid,
	"organization_id" uuid,
	"status" text DEFAULT 'received' NOT NULL,
	"business_name" text NOT NULL,
	"city" text NOT NULL,
	"owner_name" text NOT NULL,
	"contact_email" text NOT NULL,
	"team_size" text NOT NULL,
	"initial" jsonb NOT NULL,
	"details" jsonb,
	"invitation_hash" text,
	"invitation_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_applications_organization_id_unique" UNIQUE("organization_id"),
	CONSTRAINT "business_applications_invitation_hash_unique" UNIQUE("invitation_hash")
);
--> statement-breakpoint
ALTER TABLE "business_application_events" ADD CONSTRAINT "business_application_events_application_id_business_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."business_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_application_events" ADD CONSTRAINT "business_application_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_applicant_id_users_id_fk" FOREIGN KEY ("applicant_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_business_user_id_users_id_fk" FOREIGN KEY ("business_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_application_events_application_idx" ON "business_application_events" USING btree ("application_id","created_at","id");--> statement-breakpoint
CREATE INDEX "business_applications_queue_idx" ON "business_applications" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "business_applications_applicant_idx" ON "business_applications" USING btree ("applicant_id","created_at");--> statement-breakpoint
CREATE INDEX "business_applications_business_user_idx" ON "business_applications" USING btree ("business_user_id");
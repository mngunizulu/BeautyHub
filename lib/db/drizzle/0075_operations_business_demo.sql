CREATE TABLE "platform_business_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"organization_id" uuid,
	"action" text NOT NULL,
	"demo_ends_at" timestamp with time zone,
	"row_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "demo_access_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_business_audit" ADD CONSTRAINT "platform_business_audit_staff_id_platform_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_business_audit" ADD CONSTRAINT "platform_business_audit_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_business_audit_created_idx" ON "platform_business_audit" USING btree ("created_at","id");
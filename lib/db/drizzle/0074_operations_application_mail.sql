ALTER TABLE "business_application_events" ADD COLUMN "platform_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "business_application_events" ADD COLUMN "mail_template" text;--> statement-breakpoint
ALTER TABLE "business_application_events" ADD COLUMN "mail_delivery" text;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD COLUMN "approved_by_staff" uuid;--> statement-breakpoint
ALTER TABLE "business_application_events" ADD CONSTRAINT "business_application_events_platform_staff_id_platform_staff_id_fk" FOREIGN KEY ("platform_staff_id") REFERENCES "public"."platform_staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD CONSTRAINT "business_application_payments_approved_by_staff_platform_staff_id_fk" FOREIGN KEY ("approved_by_staff") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;
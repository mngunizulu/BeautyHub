CREATE TABLE "support_assignment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"performed_by" uuid NOT NULL,
	"previous_staff_id" uuid,
	"next_staff_id" uuid NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_cases" ADD COLUMN "assigned_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "support_cases" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "support_messages" ADD COLUMN "platform_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "support_assignment_events" ADD CONSTRAINT "support_assignment_events_case_id_support_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."support_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_assignment_events" ADD CONSTRAINT "support_assignment_events_performed_by_platform_staff_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_assignment_events" ADD CONSTRAINT "support_assignment_events_previous_staff_id_platform_staff_id_fk" FOREIGN KEY ("previous_staff_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_assignment_events" ADD CONSTRAINT "support_assignment_events_next_staff_id_platform_staff_id_fk" FOREIGN KEY ("next_staff_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_assignment_case_idx" ON "support_assignment_events" USING btree ("case_id","created_at","id");--> statement-breakpoint
ALTER TABLE "support_cases" ADD CONSTRAINT "support_cases_assigned_staff_id_platform_staff_id_fk" FOREIGN KEY ("assigned_staff_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_platform_staff_id_platform_staff_id_fk" FOREIGN KEY ("platform_staff_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_case_assignment_idx" ON "support_cases" USING btree ("assigned_staff_id","state","updated_at");
CREATE TABLE "platform_staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" text NOT NULL,
	"display_name" text NOT NULL,
	"is_owner" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"roles" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_provider_id_unique" UNIQUE("provider_id"),
	CONSTRAINT "platform_staff_roles_allowed" CHECK ("platform_staff"."roles" <@ ARRAY['onboarding', 'billing', 'support']::text[]),
	CONSTRAINT "platform_staff_owner_active" CHECK (NOT "platform_staff"."is_owner" OR "platform_staff"."active")
);
--> statement-breakpoint
CREATE TABLE "platform_staff_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"action" text NOT NULL,
	"roles" text[] NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_staff_audit" ADD CONSTRAINT "platform_staff_audit_actor_id_platform_staff_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_audit" ADD CONSTRAINT "platform_staff_audit_target_id_platform_staff_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."platform_staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_single_owner" ON "platform_staff" USING btree ("is_owner") WHERE "platform_staff"."is_owner";--> statement-breakpoint
CREATE INDEX "platform_staff_audit_order" ON "platform_staff_audit" USING btree ("created_at","id");
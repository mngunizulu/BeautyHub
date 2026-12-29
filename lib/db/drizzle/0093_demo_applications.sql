ALTER TABLE organizations
  ADD COLUMN demo_plan_code text CHECK (demo_plan_code IN ('starter','professional','business_pro','enterprise')),
  ADD COLUMN demo_application_only boolean NOT NULL DEFAULT false,
  ADD COLUMN demo_requested_plan_code text CHECK (demo_requested_plan_code IN ('starter','professional','business_pro','enterprise'));
--> statement-breakpoint
ALTER TABLE platform_business_audit
  ADD COLUMN demo_plan_code text CHECK (demo_plan_code IN ('starter','professional','business_pro','enterprise'));
--> statement-breakpoint
CREATE TABLE demo_settings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  days integer NOT NULL CHECK (days BETWEEN 1 AND 90),
  staff_id uuid NOT NULL REFERENCES platform_staff(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

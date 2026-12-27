CREATE TABLE account_erasure_jobs (
  provider_id text PRIMARY KEY, next_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE erasure_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reason text NOT NULL CHECK (char_length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE business_closures (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id), requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  requested_at timestamptz NOT NULL DEFAULT now(), reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
  finalized_at timestamptz, finalized_by uuid REFERENCES platform_staff(id)
);
--> statement-breakpoint
CREATE TABLE business_closure_appointments (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES business_closures(organization_id),
  action text NOT NULL CHECK (action IN ('completed','cancelled')),
  actor_id uuid NOT NULL REFERENCES platform_staff(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

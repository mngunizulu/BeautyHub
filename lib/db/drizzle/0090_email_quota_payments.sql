CREATE TABLE email_quota_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('addon', 'overage')),
  units integer NOT NULL CHECK (units > 0),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 50 AND 99999999),
  period_ends_at timestamptz,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired')),
  session_id text UNIQUE,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_quota_payment_request_unique UNIQUE (organization_id, request_id),
  CHECK ((kind = 'addon') = (period_ends_at IS NOT NULL)),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE email_quota_usage
  ADD COLUMN addon_units integer NOT NULL DEFAULT 0 CHECK (addon_units >= 0),
  ADD COLUMN overage_payment_id uuid REFERENCES email_quota_payments(id) ON DELETE SET NULL;

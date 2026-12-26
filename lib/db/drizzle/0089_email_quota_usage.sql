CREATE TABLE email_quota_usage (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  period_ends_at timestamptz NOT NULL,
  essential integer NOT NULL DEFAULT 0 CHECK (essential >= 0),
  optional integer NOT NULL DEFAULT 0 CHECK (optional >= 0),
  essential_overage integer NOT NULL DEFAULT 0 CHECK (essential_overage BETWEEN 0 AND essential),
  PRIMARY KEY (organization_id, period_ends_at)
);

--> statement-breakpoint
ALTER TABLE marketing_captured_recipients
  ADD COLUMN status text NOT NULL DEFAULT 'captured' CHECK (status IN ('captured', 'pending', 'skipped', 'failed', 'delivered')),
  ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  ADD COLUMN available_at timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE INDEX marketing_recipients_pending ON marketing_captured_recipients (available_at, capture_id, user_id)
  WHERE status = 'pending';

--> statement-breakpoint
ALTER TABLE marketing_captures ADD COLUMN delivery_mode text NOT NULL DEFAULT 'capture' CHECK (delivery_mode IN ('capture', 'resend'));

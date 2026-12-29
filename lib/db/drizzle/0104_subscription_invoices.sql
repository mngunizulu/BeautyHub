CREATE TABLE subscription_invoices (
  id uuid PRIMARY KEY,
  sequence serial NOT NULL UNIQUE,
  organization_id uuid NOT NULL,
  payment_intent_id text NOT NULL UNIQUE,
  customer_name text NOT NULL,
  recipient text,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  issued_at timestamptz NOT NULL,
  content bytea,
  state text NOT NULL CHECK (state IN ('queued', 'sent', 'review')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX subscription_invoices_delivery_idx ON subscription_invoices(state, next_attempt_at);

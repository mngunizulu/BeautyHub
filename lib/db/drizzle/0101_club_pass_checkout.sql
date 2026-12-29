CREATE TABLE club_connect_accounts (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  account_id text NOT NULL UNIQUE
);
--> statement-breakpoint
ALTER TABLE customer_clubs ADD COLUMN pass_offer jsonb;
--> statement-breakpoint
ALTER TABLE customer_club_memberships ADD COLUMN invitation_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  ADD COLUMN pass_offer jsonb;
--> statement-breakpoint
CREATE TABLE club_pass_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid NOT NULL UNIQUE,
  club_id uuid NOT NULL REFERENCES customer_clubs(id),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  account_id text NOT NULL,
  offer jsonb NOT NULL,
  checkout_session_id text UNIQUE,
  checkout_url text,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','paid','expired','review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

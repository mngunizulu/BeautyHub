CREATE TABLE customer_clubs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '',
  badge_label text,
  duration_days integer CHECK (duration_days BETWEEN 1 AND 3650)
);
--> statement-breakpoint
CREATE UNIQUE INDEX customer_clubs_name_idx ON customer_clubs(organization_id, lower(name));
--> statement-breakpoint
CREATE TABLE customer_club_memberships (
  club_id uuid NOT NULL REFERENCES customer_clubs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('invited','active','left','ended')),
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);
--> statement-breakpoint
CREATE INDEX customer_club_memberships_user_idx ON customer_club_memberships(user_id, state);

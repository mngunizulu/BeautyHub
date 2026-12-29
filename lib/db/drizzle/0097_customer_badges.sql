CREATE TABLE customer_badge_rules (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  enabled boolean NOT NULL,
  visits integer NOT NULL CHECK (visits BETWEEN 1 AND 100),
  months integer NOT NULL CHECK (months BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE customer_vip_badges (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (organization_id, user_id)
);
--> statement-breakpoint
CREATE INDEX customer_vip_badges_user_idx ON customer_vip_badges(user_id);
--> statement-breakpoint
CREATE INDEX bookings_completed_badge_idx ON bookings(location_id, ends_at) INCLUDE (user_id)
  WHERE status = 'completed' AND user_id IS NOT NULL;

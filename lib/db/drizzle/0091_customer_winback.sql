CREATE TABLE winback_settings (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  inactivity_days integer NOT NULL DEFAULT 60 CHECK (inactivity_days IN (30, 60, 90))
);
--> statement-breakpoint
CREATE TABLE winback_deliveries (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_at timestamptz NOT NULL,
  delivered_at timestamptz
);
--> statement-breakpoint
CREATE INDEX booking_winback_completed_idx ON bookings (user_id, ends_at DESC, id DESC) INCLUDE (location_id) WHERE status = 'completed';
--> statement-breakpoint
CREATE INDEX booking_winback_confirmed_idx ON bookings (user_id, ends_at) INCLUDE (location_id) WHERE status = 'confirmed';

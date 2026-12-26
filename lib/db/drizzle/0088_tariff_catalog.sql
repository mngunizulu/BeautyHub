UPDATE saas_plans SET name = 'Starter', monthly_cents = 4999, location_limit = 1 WHERE code = 'starter';
--> statement-breakpoint
UPDATE saas_plans SET name = 'Business', monthly_cents = 7999, location_limit = 1 WHERE code = 'professional';
--> statement-breakpoint
INSERT INTO saas_plans (code, name, monthly_cents, location_limit, trial_days) VALUES ('business_pro', 'Business Pro', 11999, 3, 0)
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
CREATE TABLE tariff_catalog (
  id integer PRIMARY KEY CHECK (id = 1),
  revision integer NOT NULL,
  published jsonb,
  draft jsonb
);
--> statement-breakpoint
INSERT INTO tariff_catalog (id, revision) VALUES (1, 0);
--> statement-breakpoint
CREATE TABLE tariff_catalog_audit (
  revision integer PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES platform_staff(id),
  action text NOT NULL CHECK (action IN ('draft_saved', 'published')),
  before_config jsonb NOT NULL,
  after_config jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

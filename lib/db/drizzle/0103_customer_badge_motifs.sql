ALTER TABLE customer_badge_rules ADD COLUMN motif integer NOT NULL DEFAULT 0 CHECK (motif BETWEEN 0 AND 9);
--> statement-breakpoint
ALTER TABLE customer_vip_badges ADD COLUMN motif integer NOT NULL DEFAULT 1 CHECK (motif BETWEEN 0 AND 9);
--> statement-breakpoint
ALTER TABLE customer_clubs ADD COLUMN motif integer NOT NULL DEFAULT 2 CHECK (motif BETWEEN 0 AND 9);

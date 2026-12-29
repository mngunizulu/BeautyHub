ALTER TABLE organizations ADD COLUMN booking_card_required boolean;
--> statement-breakpoint
ALTER TABLE payment_provider_references
  ADD COLUMN booking_organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  ADD COLUMN booking_card_expires_at timestamptz,
  ADD COLUMN save_card_accepted_at timestamptz;

CREATE INDEX "subscription_invoice_owner_lookup_idx" ON "subscription_invoices" ("organization_id", "issued_at", "sequence");
--> statement-breakpoint
ALTER TABLE "subscription_invoices"
  ADD COLUMN "period_starts_at" timestamp with time zone,
  ADD COLUMN "period_ends_at" timestamp with time zone;

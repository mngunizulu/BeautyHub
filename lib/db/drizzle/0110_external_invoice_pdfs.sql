ALTER TABLE "platform_invoices" ADD COLUMN "pdf" bytea;
--> statement-breakpoint
CREATE INDEX "platform_invoice_pdf_org_idx" ON "platform_invoices" ("organization_id", "recorded_at", "id") WHERE "pdf" IS NOT NULL;

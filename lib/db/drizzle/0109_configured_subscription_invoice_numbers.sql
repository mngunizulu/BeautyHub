ALTER TABLE "subscription_invoices"
  ADD COLUMN "document_number" text UNIQUE;
--> statement-breakpoint
CREATE TABLE "subscription_invoice_number_series" (
  "prefix" text PRIMARY KEY,
  "last_number" integer NOT NULL
);

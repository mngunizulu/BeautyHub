import { customType, index, integer, pgTable, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const subscriptionInvoices = pgTable("subscription_invoices", {
  id: uuid("id").primaryKey(),
  sequence: serial("sequence").notNull().unique(),
  documentNumber: text("document_number").unique(),
  organizationId: uuid("organization_id").notNull(),
  paymentIntentId: text("payment_intent_id").notNull().unique(),
  customerName: text("customer_name").notNull(),
  recipient: text("recipient"),
  amountCents: integer("amount_cents").notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
  periodStartsAt: timestamp("period_starts_at", { withTimezone: true }),
  periodEndsAt: timestamp("period_ends_at", { withTimezone: true }),
  content: bytea("content"),
  format: text("format", { enum: ["test-pdf", "zugferd-test"] }).notNull().default("test-pdf"),
  state: text("state", { enum: ["queued", "sent", "review"] }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("subscription_invoices_delivery_idx").on(table.state, table.nextAttemptAt), index("subscription_invoice_owner_lookup_idx").on(table.organizationId, table.issuedAt, table.sequence)]);

export const subscriptionInvoiceNumberSeries = pgTable("subscription_invoice_number_series", {
  prefix: text("prefix").primaryKey(),
  lastNumber: integer("last_number").notNull(),
});

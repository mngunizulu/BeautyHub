import { date, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizations } from "./identity";
import { platformStaff } from "./platform-staff";

export const platformInvoices = pgTable("platform_invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  reference: text("reference").notNull(),
  dueOn: date("due_on").notNull(),
  recordedBy: uuid("recorded_by").notNull().references(() => platformStaff.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  paidBy: uuid("paid_by").references(() => platformStaff.id),
  paidAt: timestamp("paid_at", { withTimezone: true }),
}, (table) => [
  unique("platform_invoice_reference_unique").on(table.organizationId, table.reference),
  index("platform_invoice_open_due_idx").on(table.organizationId, table.dueOn, table.id).where(sql`${table.paidAt} is null`),
]);

import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations } from "./identity";
import { platformStaff } from "./platform-staff";

export const platformBusinessAudit = pgTable("platform_business_audit", {
  id: uuid("id").defaultRandom().primaryKey(),
  staffId: uuid("staff_id").notNull().references(() => platformStaff.id),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  action: text("action", { enum: ["demo_granted", "csv_export"] }).notNull(),
  demoEndsAt: timestamp("demo_ends_at", { withTimezone: true }),
  rowCount: integer("row_count"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("platform_business_audit_created_idx").on(table.createdAt, table.id)]);


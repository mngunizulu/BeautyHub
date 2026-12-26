import { integer, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations } from "./identity";

export const emailQuotaUsage = pgTable("email_quota_usage", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  periodEndsAt: timestamp("period_ends_at", { withTimezone: true }).notNull(),
  essential: integer("essential").notNull().default(0),
  optional: integer("optional").notNull().default(0),
  essentialOverage: integer("essential_overage").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.organizationId, t.periodEndsAt] })]);

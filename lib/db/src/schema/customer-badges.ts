import { boolean, integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./identity";

export const customerBadgeRules = pgTable("customer_badge_rules", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull(),
  visits: integer("visits").notNull(),
  months: integer("months").notNull(),
  motif: integer("motif").notNull().default(0),
});

export const customerVipBadges = pgTable("customer_vip_badges", {
  motif: integer("motif").notNull().default(1),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.organizationId, t.userId] })]);

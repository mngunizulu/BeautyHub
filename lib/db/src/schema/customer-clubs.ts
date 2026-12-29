import { integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./identity";

export const customerClubs = pgTable("customer_clubs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  badgeLabel: text("badge_label"),
  durationDays: integer("duration_days"),
});

export const customerClubMemberships = pgTable("customer_club_memberships", {
  clubId: uuid("club_id").notNull().references(() => customerClubs.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  state: text("state", { enum: ["invited", "active", "left", "ended"] }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.clubId, table.userId] })]);

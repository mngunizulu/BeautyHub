import { boolean, check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const internalRoles = ["onboarding", "billing", "support"] as const;
export type InternalRole = (typeof internalRoles)[number];

export const platformStaff = pgTable("platform_staff", {
  id: uuid("id").defaultRandom().primaryKey(),
  providerId: text("provider_id").notNull().unique(),
  displayName: text("display_name").notNull(),
  isOwner: boolean("is_owner").notNull().default(false),
  active: boolean("active").notNull().default(true),
  roles: text("roles").$type<InternalRole>().array().notNull().default(sql`ARRAY[]::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("platform_staff_single_owner").on(table.isOwner).where(sql`${table.isOwner}`),
  check("platform_staff_roles_allowed", sql`${table.roles} <@ ARRAY['onboarding', 'billing', 'support']::text[]`),
  check("platform_staff_owner_active", sql`NOT ${table.isOwner} OR ${table.active}`),
]);

export const platformStaffAudit = pgTable("platform_staff_audit", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").notNull().references(() => platformStaff.id),
  targetId: uuid("target_id").notNull().references(() => platformStaff.id),
  action: text("action", { enum: ["owner_bootstrapped", "staff_added", "staff_access_changed"] }).notNull(),
  roles: text("roles").$type<InternalRole>().array().notNull(),
  active: boolean("active").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("platform_staff_audit_order").on(table.createdAt, table.id)]);


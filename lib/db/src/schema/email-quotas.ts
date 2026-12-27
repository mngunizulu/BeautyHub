import { integer, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./identity";

export const emailQuotaPayments = pgTable("email_quota_payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  requestId: uuid("request_id").notNull(),
  kind: text("kind", { enum: ["addon", "overage"] }).notNull(),
  units: integer("units").notNull(),
  amountCents: integer("amount_cents").notNull(),
  periodEndsAt: timestamp("period_ends_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  status: text("status", { enum: ["pending", "paid", "expired"] }).notNull().default("pending"),
  sessionId: text("session_id").unique(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("email_quota_payment_request_unique").on(t.organizationId, t.requestId)]);

export const emailQuotaUsage = pgTable("email_quota_usage", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  periodEndsAt: timestamp("period_ends_at", { withTimezone: true }).notNull(),
  essential: integer("essential").notNull().default(0),
  optional: integer("optional").notNull().default(0),
  essentialOverage: integer("essential_overage").notNull().default(0),
  addonUnits: integer("addon_units").notNull().default(0),
  overagePaymentId: uuid("overage_payment_id").references(() => emailQuotaPayments.id, { onDelete: "set null" }),
}, (t) => [primaryKey({ columns: [t.organizationId, t.periodEndsAt] })]);

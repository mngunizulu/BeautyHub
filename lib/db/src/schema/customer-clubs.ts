import { integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./identity";

export type ClubPassOffer = { cents: number; days: number; sellerName: string; sellerAddress: string; sellerEmail: string; benefits: string };

export const clubConnectAccounts = pgTable("club_connect_accounts", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().unique(),
});

export const customerClubs = pgTable("customer_clubs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  badgeLabel: text("badge_label"),
  motif: integer("motif").notNull().default(2),
  durationDays: integer("duration_days"),
  passOffer: jsonb("pass_offer").$type<ClubPassOffer>(),
});

export const customerClubMemberships = pgTable("customer_club_memberships", {
  clubId: uuid("club_id").notNull().references(() => customerClubs.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  state: text("state", { enum: ["invited", "active", "left", "ended"] }).notNull(),
  invitationId: uuid("invitation_id").defaultRandom().notNull().unique(),
  passOffer: jsonb("pass_offer").$type<ClubPassOffer>(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.clubId, table.userId] })]);

export const clubPassPayments = pgTable("club_pass_payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  invitationId: uuid("invitation_id").notNull().unique(),
  clubId: uuid("club_id").notNull().references(() => customerClubs.id),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  accountId: text("account_id").notNull(),
  offer: jsonb("offer").$type<ClubPassOffer>().notNull(),
  checkoutSessionId: text("checkout_session_id").unique(),
  checkoutUrl: text("checkout_url"),
  state: text("state", { enum: ["pending", "paid", "expired", "review"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
});

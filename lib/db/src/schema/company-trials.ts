import { boolean, check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { businessApplications } from "./business-applications";
import { users } from "./identity";

export const companyTrialIdentities = pgTable("company_trial_identities", {
  id: uuid("id").defaultRandom().primaryKey(),
  fingerprint: text("fingerprint").notNull().unique(),
  historyReviewed: boolean("history_reviewed").notNull().default(false),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
}, (table) => [check("company_trial_fingerprint_format", sql`${table.fingerprint} ~ '^[0-9a-f]{64}$'`)]);

export const companyTrialVerifications = pgTable("company_trial_verifications", {
  applicationId: uuid("application_id").primaryKey().references(() => businessApplications.id, { onDelete: "cascade" }),
  companyId: uuid("company_id").notNull().references(() => companyTrialIdentities.id),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull().defaultNow(),
  evidenceType: text("evidence_type", { enum: ["register", "name_address"] }).notNull(),
}, (table) => [check("company_trial_evidence_type", sql`${table.evidenceType} in ('register', 'name_address')`)]);


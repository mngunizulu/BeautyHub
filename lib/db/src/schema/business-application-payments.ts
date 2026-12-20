import { platformStaff } from "./platform-staff";
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { businessApplications } from "./business-applications";
import { saasPlans } from "./subscriptions";
import { users } from "./identity";

export const businessApplicationPayments = pgTable("business_application_payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().unique().references(() => businessApplications.id, { onDelete: "cascade" }),
  businessUserId: uuid("business_user_id").references(() => users.id, { onDelete: "set null" }),
  approvedByStaff: uuid("approved_by_staff").references(() => platformStaff.id),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  planCode: text("plan_code", { enum: ["starter", "professional", "enterprise"] }).notNull().references(() => saasPlans.code),
  locationLimit: integer("location_limit"),
  amountCents: integer("amount_cents").notNull(),
  method: text("method", { enum: ["card", "sepa_debit"] }).notNull(),
  status: text("status", { enum: ["setup", "ready", "queued", "processing", "action_required", "failed", "paid", "review"] }).notNull().default("setup"),
  providerCustomerId: text("provider_customer_id"),
  providerMethodId: text("provider_method_id"),
  providerIntentId: text("provider_intent_id").unique(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
}, (table) => [index("business_application_payments_jobs_idx").on(table.status, table.nextAttemptAt)]);

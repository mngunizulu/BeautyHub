import { platformStaff } from "./platform-staff";
import { boolean, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { businessApplications } from "./business-applications";
import { saasPlans } from "./subscriptions";
import { organizations, users } from "./identity";

export const businessApplicationPayments = pgTable("business_application_payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().unique().references(() => businessApplications.id, { onDelete: "cascade" }),
  businessUserId: uuid("business_user_id").references(() => users.id, { onDelete: "set null" }),
  approvedByStaff: uuid("approved_by_staff").references(() => platformStaff.id),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  planCode: text("plan_code", { enum: ["starter", "professional", "business_pro", "enterprise"] }).notNull().references(() => saasPlans.code),
  locationLimit: integer("location_limit"),
  amountCents: integer("amount_cents").notNull(),
  method: text("method", { enum: ["card", "sepa_debit"] }).notNull(),
  status: text("status", { enum: ["setup", "ready", "queued", "processing", "action_required", "failed", "paid", "review", "cancelled"] }).notNull().default("setup"),
  providerCustomerId: text("provider_customer_id"),
  providerMethodId: text("provider_method_id"),
  providerIntentId: text("provider_intent_id").unique(),
  renewalStoppedAt: timestamp("renewal_stopped_at", { withTimezone: true }),
  renewalConsentAt: timestamp("renewal_consent_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  scheduledBilling: boolean("scheduled_billing").notNull().default(false),
  freePeriodEndsAt: timestamp("free_period_ends_at", { withTimezone: true }),
  firstDueAt: timestamp("first_due_at", { withTimezone: true }),
  sepaNoticeSentAt: timestamp("sepa_notice_sent_at", { withTimezone: true }),
  subscriptionCancelledAt: timestamp("subscription_cancelled_at", { withTimezone: true }),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
}, (table) => [index("business_application_payments_jobs_idx").on(table.status, table.nextAttemptAt)]);

export const businessTestRenewals = pgTable("business_test_renewals", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  paymentId: uuid("payment_id").notNull().references(() => businessApplicationPayments.id, { onDelete: "cascade" }),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status", { enum: ["queued", "processing", "paid", "failed", "review"] }).notNull(),
  providerIntentId: text("provider_intent_id").unique(),
  retryToken: uuid("retry_token").unique(),
  recoverySessionId: text("recovery_session_id").unique(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("business_test_renewal_period_unique").on(table.organizationId, table.dueAt),
  index("business_test_renewal_due_idx").on(table.status, table.nextCheckAt),
]);

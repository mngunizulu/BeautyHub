import { pgTable, text, uuid, timestamp, primaryKey, uniqueIndex, boolean, check, integer } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";

// Identity comes from a verified managed provider, never a browser-supplied role.
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  externalIdentityId: text("external_identity_id").notNull().unique(),
  // NULL identifies an existing account whose domain has not been assigned.
  accountDomain: text("account_domain", { enum: ["consumer", "business"] }),
  email: text("email").notNull().default(""),
  emailVerified: boolean("email_verified").notNull().default(false),
  displayName: text("display_name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  bookingEmailsEnabled: boolean("booking_emails_enabled").notNull().default(true),
  emailLanguage: text("email_language", { enum: ["de", "en"] }).notNull().default("de"),
  emailNotifications: boolean("email_notifications").notNull().default(true),
  customerTermsVersion: text("customer_terms_version"),
  customerTermsAcceptedAt: timestamp("customer_terms_accepted_at", { withTimezone: true }),
  marketingConsent: boolean("marketing_consent").notNull().default(false),
  deletionRequestedAt: timestamp("deletion_requested_at", { withTimezone: true }),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check("users_account_domain_allowed", sql`${table.accountDomain} in ('consumer', 'business')`)]);

export const platformAdminBootstraps = pgTable("platform_admin_bootstraps", {
  id: uuid("id").defaultRandom().primaryKey(),
  targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "set null" }),
  databaseRole: text("database_role").notNull(),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
});

export const erasedTestIdentities = pgTable("erased_test_identities", {
  providerDigest: text("provider_digest").primaryKey(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  erasedAt: timestamp("erased_at", { withTimezone: true }).notNull().defaultNow(),
});

export const deletionRequestReviews = pgTable("deletion_request_reviews", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
  reviewerId: uuid("reviewer_id").references(() => users.id, { onDelete: "set null" }),
}, (table) => [primaryKey({ columns: [table.userId, table.requestedAt] })]);

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  bookingCardRequired: boolean("booking_card_required"),
  strictOnlineScheduling: boolean("strict_online_scheduling").notNull().default(true),
  contractLocationLimit: integer("contract_location_limit"),
  firstPaymentPending: boolean("first_payment_pending").notNull().default(false),
  demoAccessEndsAt: timestamp("demo_access_ends_at", { withTimezone: true }),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  demoPlanCode: text("demo_plan_code", { enum: ["starter", "professional", "business_pro", "enterprise"] }),
  demoApplicationOnly: boolean("demo_application_only").notNull().default(false),
  demoRequestedPlanCode: text("demo_requested_plan_code", { enum: ["starter", "professional", "business_pro", "enterprise"] }),
  isDemo: boolean("is_demo").notNull().default(false),
  keepsLegacyFeatures: boolean("keeps_legacy_features").notNull().default(false),
  description: text("description").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  website: text("website").notNull().default(""),
  socialUrl: text("social_url").notNull().default(""),
  logoUrl: text("logo_url").notNull().default(""),
  onboardingStep: text("onboarding_step").notNull().default("1"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable("business_memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["owner", "manager", "employee"] }).notNull(),
  status: text("status", { enum: ["active", "inactive", "removed"] }).notNull().default("active"),
}, (table) => [
  uniqueIndex("membership_user_organization_unique").on(table.userId, table.organizationId),
  check("membership_role_allowed", sql`${table.role} in ('owner', 'manager', 'employee')`),
  check("membership_status_allowed", sql`${table.status} in ('active', 'inactive', 'removed')`),
]);

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertOrganizationSchema = createInsertSchema(organizations).omit({ id: true, createdAt: true });
export const insertMembershipSchema = createInsertSchema(memberships).omit({ id: true });
export type User = typeof users.$inferSelect;
export type Organization = typeof organizations.$inferSelect;
export type Membership = typeof memberships.$inferSelect;

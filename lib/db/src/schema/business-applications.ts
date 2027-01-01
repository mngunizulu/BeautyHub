import { platformStaff } from "./platform-staff";
import { boolean, integer, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./identity";

export const applicationStatuses = ["received", "initial_review", "invited", "submitted", "awaiting_final", "changes_requested", "rejected", "approved", "withdrawn"] as const;

export const businessApplications = pgTable("business_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicantId: uuid("applicant_id").references(() => users.id, { onDelete: "set null" }),
  assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
  businessUserId: uuid("business_user_id").references(() => users.id, { onDelete: "set null" }),
  organizationId: uuid("organization_id").unique().references(() => organizations.id, { onDelete: "set null" }),
  status: text("status", { enum: applicationStatuses }).notNull().default("received"),
  businessName: text("business_name").notNull(),
  city: text("city").notNull(),
  ownerName: text("owner_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  teamSize: text("team_size").notNull(),
  initial: jsonb("initial").$type<{ postalCode: string; country: string; categoryIds: string[]; phone?: string; street?: string; houseNumber?: string; locationCount?: number; message?: string; plan?: string; source?: string; businessEmail?: string; language?: "de" | "en" }>().notNull(),
  details: jsonb("details").$type<{ legalName: string; legalForm: string; representative: string; street: string; houseNumber: string; postalCode: string; city: string; billingAddress?: string; tradingName?: string; taxNumber?: string; phone?: string; register?: string; civilNames?: string; vatId?: string; businessTaxId?: string }>(),
  trackingHash: text("tracking_hash").unique(),
  trackingExpiresAt: timestamp("tracking_expires_at", { withTimezone: true }),
  enterpriseOffer: jsonb("enterprise_offer").$type<{ amountCents: number; locationLimit: number }>(),
  activationMailQueued: boolean("activation_mail_queued").notNull().default(false),
  activationMailAttempts: integer("activation_mail_attempts").notNull().default(0),
  activationMailRetryAt: timestamp("activation_mail_retry_at", { withTimezone: true }),
  activationMailSentAt: timestamp("activation_mail_sent_at", { withTimezone: true }),
  agreementVersion: text("agreement_version"),
  agreementAcceptedAt: timestamp("agreement_accepted_at", { withTimezone: true }),
  invitationHash: text("invitation_hash").unique(),
  invitationExpiresAt: timestamp("invitation_expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("business_applications_queue_idx").on(table.status, table.createdAt, table.id),
  index("business_applications_applicant_idx").on(table.applicantId, table.createdAt),
  index("business_applications_business_user_idx").on(table.businessUserId),
]);

export const businessApplicationEvents = pgTable("business_application_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().references(() => businessApplications.id, { onDelete: "cascade" }),
  platformStaffId: uuid("platform_staff_id").references(() => platformStaff.id, { onDelete: "set null" }),
  mailTemplate: text("mail_template"),
  mailDelivery: text("mail_delivery", { enum: ["pending", "captured", "sent", "failed", "manual"] }),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  fromStatus: text("from_status", { enum: applicationStatuses }),
  toStatus: text("to_status", { enum: applicationStatuses }).notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("business_application_events_application_idx").on(table.applicationId, table.createdAt, table.id)]);

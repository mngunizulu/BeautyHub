import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./identity";
import { platformStaff } from "./platform-staff";

export const accountErasureJobs = pgTable("account_erasure_jobs", {
  providerId: text("provider_id").primaryKey(),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
});
export const erasureFeedback = pgTable("erasure_feedback", {
  id: uuid("id").defaultRandom().primaryKey(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const businessClosures = pgTable("business_closures", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  reason: text("reason").notNull().default(""),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  finalizedBy: uuid("finalized_by").references(() => platformStaff.id),
});
export const businessClosureAppointments = pgTable("business_closure_appointments", {
  bookingId: uuid("booking_id").primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => businessClosures.organizationId),
  action: text("action", { enum: ["completed", "cancelled"] }).notNull(),
  actorId: uuid("actor_id").notNull().references(() => platformStaff.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

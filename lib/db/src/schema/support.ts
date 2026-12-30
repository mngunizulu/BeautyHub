import { platformStaff } from "./platform-staff";
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";

export const supportCases = pgTable("support_cases", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  state: text("state", { enum: ["open", "resolved"] }).notNull().default("open"),
  assignedStaffId: uuid("assigned_staff_id").references(() => platformStaff.id),
  revision: integer("revision").notNull().default(0),
  customerReadAt: timestamp("customer_read_at", { withTimezone: true }),  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("support_case_customer").on(t.customerId, t.updatedAt),
  index("support_case_assignment_idx").on(t.assignedStaffId, t.state, t.updatedAt),
  index("support_case_queue").on(t.state, t.updatedAt),
  check("support_case_state", sql`${t.state} in ('open', 'resolved')`),
]);

export const supportMessages = pgTable("support_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  caseId: uuid("case_id").notNull().references(() => supportCases.id, { onDelete: "cascade" }),
  platformStaffId: uuid("platform_staff_id").references(() => platformStaff.id),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["customer", "staff", "resolved", "reopened"] }).notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("support_message_case").on(t.caseId, t.createdAt),
  check("support_message_kind", sql`${t.kind} in ('customer', 'staff', 'resolved', 'reopened')`),
]);

export const supportAssignmentEvents = pgTable("support_assignment_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  caseId: uuid("case_id").notNull().references(() => supportCases.id, { onDelete: "cascade" }),
  performedBy: uuid("performed_by").notNull().references(() => platformStaff.id),
  previousStaffId: uuid("previous_staff_id").references(() => platformStaff.id),
  nextStaffId: uuid("next_staff_id").notNull().references(() => platformStaff.id),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("support_assignment_case_idx").on(table.caseId, table.createdAt, table.id)]);

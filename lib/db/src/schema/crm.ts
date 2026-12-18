import { customType, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { reservations } from "./booking";
import { locations } from "./catalog";
import { memberships, organizations, users } from "./identity";

export const crmCustomers = pgTable("crm_customers", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  contactPreference: text("contact_preference", { enum: ["none", "phone", "email"] }).notNull().default("none"),
  notes: text("notes").notNull().default(""),
  tags: text("tags").array().notNull(),
  revision: integer("revision").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("crm_customers_tenant_name_idx").on(t.organizationId, t.name), index("crm_customers_location_name_idx").on(t.locationId, t.name, t.id)]);

export const crmLocationGrants = pgTable("crm_location_grants", {
  membershipId: uuid("membership_id").notNull().references(() => memberships.id, { onDelete: "cascade" }),
  locationId: uuid("location_id").notNull().references(() => locations.id, { onDelete: "cascade" }),
}, (t) => [
  primaryKey({ columns: [t.membershipId, t.locationId] }),
  index("crm_location_grants_location_idx").on(t.locationId),
]);

export const staffPermissions = pgTable("staff_permissions", {
  membershipId: uuid("membership_id").notNull().references(() => memberships.id, { onDelete: "cascade" }),
  locationId: uuid("location_id").notNull().references(() => locations.id, { onDelete: "cascade" }),
  permission: text("permission", { enum: ["reports.read", "reports.export", "crm.edit", "services.edit", "appointments.status", "payments.record"] }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.membershipId, t.locationId, t.permission] }),
  index("staff_permissions_location_idx").on(t.locationId),
]);

export const crmAppointmentLinks = pgTable("crm_appointment_links", {
  bookingId: uuid("booking_id").primaryKey().references(() => reservations.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => crmCustomers.id, { onDelete: "cascade" }),
}, (t) => [index("crm_appointment_customer_idx").on(t.customerId)]);

const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const crmAttachments = pgTable("crm_attachments", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => crmCustomers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  content: bytes("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("crm_attachment_customer_idx").on(t.customerId)]);

export const customerBookingBlocks = pgTable("customer_booking_blocks", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.userId] })]);

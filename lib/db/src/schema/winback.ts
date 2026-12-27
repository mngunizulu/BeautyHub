import { boolean, integer, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { reservations } from "./booking";
import { organizations } from "./identity";

export const winbackSettings = pgTable("winback_settings", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  inactivityDays: integer("inactivity_days").notNull().default(60),
});

export const winbackDeliveries = pgTable("winback_deliveries", {
  bookingId: uuid("booking_id").primaryKey().references(() => reservations.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull().default(0),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
});

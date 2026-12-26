import { integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { platformStaff } from "./platform-staff";

export type TariffOptions = {
  profileLimit: number | null;
  emailLimit: number | null;
  enabled: string[];
};
export type TariffConfiguration = Record<"starter" | "professional" | "business_pro" | "enterprise", TariffOptions>;

export const tariffCatalog = pgTable("tariff_catalog", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull(),
  published: jsonb("published").$type<TariffConfiguration>(),
  draft: jsonb("draft").$type<TariffConfiguration>(),
});

export const tariffCatalogAudit = pgTable("tariff_catalog_audit", {
  revision: integer("revision").primaryKey(),
  actorId: uuid("actor_id").notNull().references(() => platformStaff.id),
  action: text("action", { enum: ["draft_saved", "published"] }).notNull(),
  beforeConfig: jsonb("before_config").$type<TariffConfiguration>().notNull(),
  afterConfig: jsonb("after_config").$type<TariffConfiguration>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

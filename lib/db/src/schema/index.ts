// Export your models here. Add one export per file
// export * from "./posts";
//
// Each model/table should ideally be split into different files.
// Each model/table should define a Drizzle table, insert schema, and types:
//
//   import { pgTable, text, serial } from "drizzle-orm/pg-core";
//   import { createInsertSchema } from "drizzle-zod";
//   import { z } from "zod/v4";
//
//   export const postsTable = pgTable("posts", {
//     id: serial("id").primaryKey(),
//     title: text("title").notNull(),
//   });
//
//   export const insertPostSchema = createInsertSchema(postsTable).omit({ id: true });
//   export type InsertPost = z.infer<typeof insertPostSchema>;
//   export type Post = typeof postsTable.$inferSelect;

export * from "./identity";
export * from "./catalog";
export * from "./operations";export * from "./marketplace";
export * from "./booking";
export * from "./staff-breaks";
export * from "./crm";
export * from "./professional-pricing";
export * from "./reviews";
export * from "./booking-notifications";
export * from "./pos";
export * from "./inventory";
export * from "./marketing";
export * from "./loyalty";
export * from "./packages";
export * from "./subscriptions";
export * from "./support";
export * from "./platform-settings";
export * from "./business-applications";
export * from "./business-application-payments";
export * from "./company-trials";
export * from "./platform-staff";
export * from "./platform-business-audit";
export * from "./platform-invoices";

export * from "./tariff-catalog";

export * from "./email-quotas";

export * from "./winback";

export * from "./erasure";

export * from "./customer-badges";

export * from "./customer-clubs";
export * from "./subscription-invoices";

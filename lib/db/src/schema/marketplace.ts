import { boolean, customType, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { locations } from "./catalog";
import { users } from "./identity";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const customerPublicProfiles = pgTable("customer_public_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull().unique(),
  displayName: text("display_name").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  showPhoto: boolean("show_photo").notNull().default(false),
  badges: jsonb("badges").$type<{ organizationId: string; kind: "regular" | "vip" | "club"; clubId?: string }[]>().notNull().default([]),
});

export const customerProfilePhotos = pgTable("customer_profile_photos", {
  version: uuid("version").defaultRandom().notNull(),
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  content: bytea("content").notNull(),
});

export const galleryPhotos = pgTable("gallery_photos", {
  id: uuid("id").defaultRandom().primaryKey(),
  locationId: uuid("location_id").notNull().references(() => locations.id, { onDelete: "cascade" }),
  alt: text("alt").notNull(),
  mime: text("mime").notNull(),
  content: bytea("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("gallery_photos_location_idx").on(t.locationId)]);

export const homepagePhotos = pgTable("homepage_photos", {
  id: uuid("id").defaultRandom().primaryKey(),
  alt: text("alt").notNull(),
  mime: text("mime").notNull(),
  content: bytea("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const homepagePhotoPlacements = pgTable("homepage_photo_placements", {
  target: text("target").primaryKey(),
  photoId: uuid("photo_id").notNull().references(() => homepagePhotos.id, { onDelete: "cascade" }),
});

export const homepageBannerSlides = pgTable("homepage_banner_slides", {
  photoId: uuid("photo_id").primaryKey().references(() => homepagePhotos.id, { onDelete: "cascade" }),
  position: integer("position").notNull().unique(),
  durationSeconds: integer("duration_seconds").notNull(),
});

export const favorites = pgTable("favorites", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  locationId: uuid("location_id").notNull().references(() => locations.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.locationId] }), index("favorites_location_idx").on(t.locationId)]);

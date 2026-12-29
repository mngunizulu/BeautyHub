import { and, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { customerProfilePhotos, customerPublicProfiles, db, users } from "@workspace/db";
import { sendImage } from "../lib/gallery-image";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { requireAccountDomain, requireAuthentication } from "../middlewares/authentication";
import { badgeKey, listCustomerBadges } from "../services/customer-badges";

const path = "/me/public-profile";
const publicPath = "/customer-profiles/:id";
const settings = z.strictObject({
  enabled: z.boolean(),
  displayName: z.string().trim().min(2).max(60),
  showPhoto: z.boolean(),
  photoVersion: z.uuid().nullable(),
  badges: z.array(z.discriminatedUnion("kind", [
    z.strictObject({ organizationId: z.uuid(), kind: z.literal("regular") }),
    z.strictObject({ organizationId: z.uuid(), kind: z.literal("vip") }),
    z.strictObject({ organizationId: z.uuid(), kind: z.literal("club"), clubId: z.uuid() }),
  ])).max(250)
    .refine((badges) => new Set(badges.map(badgeKey)).size === badges.length),
});
const privateProfile = { id: null, displayName: "", enabled: false, showPhoto: false, badges: [] };

export const customerPublicProfileRouter = Router();
customerPublicProfileRouter.use(path, requireAuthentication, requireAccountDomain("consumer"));

customerPublicProfileRouter.get(path, async (req, res) => {
  const userId = req.identity!.id;
  const [[profile], badges, [photo]] = await Promise.all([
    db.select().from(customerPublicProfiles).where(eq(customerPublicProfiles.userId, userId)),
    listCustomerBadges(userId),
    db.select({ version: customerProfilePhotos.version }).from(customerProfilePhotos).where(eq(customerProfilePhotos.userId, userId)),
  ]);
  const { id, displayName, enabled, showPhoto, badges: grants } = profile ?? privateProfile;
  res.json({ id, displayName, enabled, showPhoto, grants, badges, hasPhoto: !!photo, photoVersion: photo?.version ?? null });
});

customerPublicProfileRouter.put(path, async (req, res) => {
  const { photoVersion, ...data } = input(settings, req.body);
  const userId = req.identity!.id;
  const [profile] = await db.transaction(async (tx) => {
    const [active] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.externalIdentityId, req.identity!.externalIdentityId))).for("update");
    if (!active) throw new HttpError(401, "Bitte melde dich erneut an.");
    const [available, [photo]] = await Promise.all([
      listCustomerBadges(userId, tx),
      tx.select({ version: customerProfilePhotos.version }).from(customerProfilePhotos).where(eq(customerProfilePhotos.userId, userId)),
    ]);
    const availableKeys = new Set(available.map(badgeKey));
    const matchingPhoto = !!photo && photo.version === photoVersion;
    if (data.enabled && data.showPhoto && !matchingPhoto) {
      throw new HttpError(409, "Das Profilfoto wurde geändert. Bitte lade die Einstellungen erneut.");
    }
    const updated = { ...data, showPhoto: data.showPhoto && matchingPhoto,
      badges: data.badges.filter((badge) => availableKeys.has(badgeKey(badge))) };
    return tx.insert(customerPublicProfiles).values({ userId, ...updated })
      .onConflictDoUpdate({ target: customerPublicProfiles.userId, set: updated })
      .returning({ id: customerPublicProfiles.id });
  });
  res.json(profile);
});

customerPublicProfileRouter.use(publicPath, (_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
  next();
});
const published = (id: string) => and(eq(customerPublicProfiles.id, id), eq(customerPublicProfiles.enabled, true),
  sql`${users.externalIdentityId} not like 'erased:%'`, sql`${users.accountDomain} is distinct from 'business'`);
const missing = () => new HttpError(404, "Öffentliches Kundenprofil nicht gefunden.");

customerPublicProfileRouter.get(publicPath, async (req, res) => {
  const id = uuid(req.params.id);
  const result = await db.transaction(async (tx) => {
    const [profile] = await tx.select({
      userId: customerPublicProfiles.userId, displayName: customerPublicProfiles.displayName,
      grants: customerPublicProfiles.badges,
      hasPhoto: sql<boolean>`coalesce(${customerPublicProfiles.showPhoto} and ${customerProfilePhotos.userId} is not null, false)`,
    }).from(customerPublicProfiles).innerJoin(users, eq(users.id, customerPublicProfiles.userId))
      .leftJoin(customerProfilePhotos, eq(customerProfilePhotos.userId, users.id)).where(published(id));
    if (!profile) throw missing();
    const grants = new Set(profile.grants.map(badgeKey));
    const badges = grants.size ? (await listCustomerBadges(profile.userId, tx)).filter((badge) => grants.has(badgeKey(badge)))
      .map((badge) => ({ name: badge.name, kind: badge.kind, ...("label" in badge ? { label: badge.label } : {}) })) : [];
    return { displayName: profile.displayName, hasPhoto: profile.hasPhoto, badges };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(result);
});

customerPublicProfileRouter.get(publicPath + "/photo", async (req, res) => {
  const [photo] = await db.select({ mime: customerProfilePhotos.mime, content: customerProfilePhotos.content })
    .from(customerPublicProfiles).innerJoin(users, eq(users.id, customerPublicProfiles.userId))
    .innerJoin(customerProfilePhotos, eq(customerProfilePhotos.userId, users.id))
    .where(and(published(uuid(req.params.id)), eq(customerPublicProfiles.showPhoto, true)));
  res.set("Cross-Origin-Resource-Policy", "same-origin");
  sendImage(res, photo);
});

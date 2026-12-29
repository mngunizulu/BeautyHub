import { randomUUID } from "node:crypto";
import { raw, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, eq } from "drizzle-orm";
import { customerProfilePhotos, customerPublicProfiles, db, users } from "@workspace/db";
import { galleryImageTypes, sendImage, validateGalleryImage } from "../lib/gallery-image";
import { HttpError } from "../lib/http-error";
import { requireAccountDomain, requireAuthentication } from "../middlewares/authentication";

const path = "/me/profile-photo";
const maxPhotoBytes = 2 * 1024 * 1024;
const profileDimensions = { minWidth: 128, minHeight: 128, maxWidth: 512, maxHeight: 512 };
export const customerProfilePhotoRouter = Router();
customerProfilePhotoRouter.use(path, requireAuthentication, requireAccountDomain("consumer"));

customerProfilePhotoRouter.get(path, async (req, res) => {
  const [photo] = await db.select({ mime: customerProfilePhotos.mime, content: customerProfilePhotos.content })
    .from(customerProfilePhotos).where(eq(customerProfilePhotos.userId, req.identity!.id));
  res.set("Cross-Origin-Resource-Policy", "same-origin");
  sendImage(res, photo);
});

customerProfilePhotoRouter.put(path,
  rateLimit({ windowMs: 60000, limit: 12, keyGenerator: (req) => req.identity!.id }),
  raw({ type: galleryImageTypes, limit: maxPhotoBytes, inflate: false }), async (req, res) => {
    const mime = validateGalleryImage(req.body, req.is(galleryImageTypes) || undefined, profileDimensions);
    const { id, externalIdentityId } = req.identity!;
    await db.transaction(async (tx) => {
      const [active] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.id, id), eq(users.externalIdentityId, externalIdentityId))).for("update");
      if (!active) throw new HttpError(401, "Bitte melde dich erneut an.");
      await tx.update(customerPublicProfiles).set({ showPhoto: false }).where(eq(customerPublicProfiles.userId, id));
      const photo = { mime, content: req.body as Buffer, version: randomUUID() };
      await tx.insert(customerProfilePhotos).values({ userId: id, ...photo })
        .onConflictDoUpdate({ target: customerProfilePhotos.userId, set: photo });
    });
    res.status(204).end();
  });

customerProfilePhotoRouter.delete(path, async (req, res) => {
  const userId = req.identity!.id;
  await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    await tx.update(customerPublicProfiles).set({ showPhoto: false }).where(eq(customerPublicProfiles.userId, userId));
    await tx.delete(customerProfilePhotos).where(eq(customerProfilePhotos.userId, userId));
  });
  res.status(204).end();
});

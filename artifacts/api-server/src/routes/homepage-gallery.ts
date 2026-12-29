import { raw, Router, type IRouter } from "express";
import { and, asc, count, eq, exists, inArray, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { categories, db, homepageBannerSlides, homepagePhotoPlacements, homepagePhotos } from "@workspace/db";
import { galleryImageBytes, galleryImageTypes, sendImage, validateGalleryImage } from "../lib/gallery-image";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";

// The foundation router enforces platform administrator access on /admin.
export const homepageGalleryRouter: IRouter = Router();
const adminPath = "/admin/homepage-gallery";
const opsPath = "/ops/homepage-gallery";
homepageGalleryRouter.use(opsPath, (_req, res, next) => {
  if (!res.locals.platformStaff?.isOwner) throw new HttpError(403, "Nur Plattform-Owner können die Startseite verwalten.");
  next();
});
const publicPath = "/marketplace/homepage-images";
const metadata = { id: homepagePhotos.id, alt: homepagePhotos.alt };
const image = { mime: homepagePhotos.mime, content: homepagePhotos.content };
const placements = () => db.select({ target: homepagePhotoPlacements.target, id: homepagePhotos.id, alt: homepagePhotos.alt })
  .from(homepagePhotoPlacements).innerJoin(homepagePhotos, eq(homepagePhotos.id, homepagePhotoPlacements.photoId));

async function slides() {
  const rows = await db.select({ id: homepagePhotos.id, alt: homepagePhotos.alt, durationSeconds: homepageBannerSlides.durationSeconds })
    .from(homepageBannerSlides).leftJoin(homepagePhotos, eq(homepagePhotos.id, homepageBannerSlides.photoId))
    .orderBy(asc(homepageBannerSlides.position));
  const main = { id: "main", alt: "Bookity-Hauptbild", durationSeconds: 6 };
  const ordered = rows.map((row) => row.id && row.alt ? { ...row, id: row.id, alt: row.alt } : { ...main, durationSeconds: row.durationSeconds });
  return ordered.some(({ id }) => id === main.id) ? ordered : [main, ...ordered];
}

homepageGalleryRouter.get(publicPath, async (_req, res) => {
  const [assigned, banner] = await Promise.all([placements(), slides()]);
  res.set("Cache-Control", "no-store").json([
    ...assigned, ...banner.map((slide) => ({ ...slide, target: "hero-slide" })),
  ]);
});
homepageGalleryRouter.get(publicPath + "/:id", async (req, res) => {
  const [photo] = await db.select(image).from(homepagePhotos).where(and(eq(homepagePhotos.id, uuid(req.params.id)),
    or(exists(db.select({ id: homepagePhotoPlacements.photoId }).from(homepagePhotoPlacements)
      .where(eq(homepagePhotoPlacements.photoId, homepagePhotos.id))),
    exists(db.select({ id: homepageBannerSlides.photoId }).from(homepageBannerSlides)
      .where(eq(homepageBannerSlides.photoId, homepagePhotos.id))))));

  sendImage(res, photo);
});

homepageGalleryRouter.get([adminPath, opsPath], async (_req, res) => {
  const [photos, assigned, banner] = await Promise.all([
    db.select(metadata).from(homepagePhotos).orderBy(asc(homepagePhotos.createdAt), asc(homepagePhotos.id)),
    placements(), slides(),
  ]);
  res.json({ photos, placements: assigned, slides: banner });
});

homepageGalleryRouter.post([adminPath, opsPath], raw({ type: galleryImageTypes, limit: galleryImageBytes, inflate: false }), async (req, res) => {
  const alt = input(z.string().trim().min(1).max(160), req.query.alt);
  const mime = validateGalleryImage(req.body, req.is(galleryImageTypes) || undefined);
  const photo = await db.transaction(async (tx) => {
    await tx.execute(sql`lock table homepage_photos in share row exclusive mode`);
    const [current] = await tx.select({ total: count() }).from(homepagePhotos);
    if (current!.total >= 24) throw new HttpError(409, "Die Startseitengalerie enthält bereits 24 Fotos.");
    const [created] = await tx.insert(homepagePhotos).values({ alt, mime, content: req.body }).returning(metadata);
    return created;
  });
  res.status(201).json(photo);
});

homepageGalleryRouter.put(adminPath + "/placements/:target", async (req, res) => {
  const target = input(z.string().regex(/^(hero|category:[a-z0-9-]{1,100})$/), req.params.target);
  const { photoId } = input(z.strictObject({ photoId: z.uuid().nullable() }), req.body);
  await db.transaction(async (tx) => {
    if (target.startsWith("category:")) {
      const [category] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.slug, target.slice(9)));
      if (!category) throw new HttpError(404, "Kategorie nicht gefunden.");
    }
    if (!photoId) {
      await tx.delete(homepagePhotoPlacements).where(eq(homepagePhotoPlacements.target, target));
      return;
    }
    const [photo] = await tx.select(metadata).from(homepagePhotos).where(eq(homepagePhotos.id, photoId)).for("key share");
    if (!photo) throw new HttpError(404, "Foto nicht gefunden.");
    await tx.insert(homepagePhotoPlacements).values({ target, photoId })
      .onConflictDoUpdate({ target: homepagePhotoPlacements.target, set: { photoId } });
  });
  res.status(204).end();
});
homepageGalleryRouter.get([adminPath + "/:id", opsPath + "/:id"], async (req, res) => {
  const [photo] = await db.select(image).from(homepagePhotos).where(eq(homepagePhotos.id, uuid(req.params.id)));
  sendImage(res, photo);
});
homepageGalleryRouter.delete([adminPath + "/:id", opsPath + "/:id"], async (req, res) => {
  const [photo] = await db.delete(homepagePhotos).where(eq(homepagePhotos.id, uuid(req.params.id))).returning(metadata);
  if (!photo) throw new HttpError(404, "Foto nicht gefunden.");
  res.status(204).end();
});

homepageGalleryRouter.put(opsPath + "/banner", async (req, res) => {
  const { slides: requested } = input(z.strictObject({ slides: z.array(z.strictObject({
    id: z.union([z.uuid(), z.literal("main")]), durationSeconds: z.number().int().min(3).max(60),
  })).max(9).refine((rows) => new Set(rows.map(({ id }) => id)).size === rows.length) }), req.body);
  const photosRequested = requested.filter(({ id }) => id !== "main");
  if (photosRequested.length > 8) throw new HttpError(400, "Bis zu acht zusätzliche Bannerbilder sind möglich.");
  await db.transaction(async (tx) => {
    if (photosRequested.length) {
      const photos = await tx.select({ id: homepagePhotos.id }).from(homepagePhotos)
        .where(inArray(homepagePhotos.id, photosRequested.map(({ id }) => id))).orderBy(asc(homepagePhotos.id)).for("key share");
      if (photos.length !== photosRequested.length) throw new HttpError(409, "Ein Bannerfoto ist nicht mehr verfügbar.");
    }
    await tx.execute(sql`lock table homepage_banner_slides in share row exclusive mode`);
    await tx.delete(homepageBannerSlides);
    if (requested.length) await tx.insert(homepageBannerSlides).values(requested.map(({ id, durationSeconds }, position) =>
      ({ photoId: id === "main" ? null : id, durationSeconds, position })));
  });
  res.status(204).end();
});

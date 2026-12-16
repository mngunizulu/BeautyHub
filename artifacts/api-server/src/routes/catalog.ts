import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { findBusinessesWithAvailability } from "../services/marketplace-availability";
import {
  ListBusinessesQueryParams, ListBusinessesResponse, GetBusinessParams,
  GetBusinessResponse, ListCategoriesResponse, GetMarketplaceSummaryResponse,
} from "@workspace/api-zod";
import { input } from "../lib/input";
import { findPublicPostalPlaces, findPublicBusinesses, findPublicBusiness, findPublicReviews, findCategories, catalogSummary } from "../repositories/catalog";

const router: IRouter = Router();

router.get("/postal-places/:postalCode", async (req, res) => {
  const postalCode = input(z.string().regex(/^\d{5}$/), req.params.postalCode);
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json(await findPublicPostalPlaces(postalCode));
});

router.get("/categories", async (_req, res): Promise<void> => {
  res.json(ListCategoriesResponse.parse(await findCategories()));
});

router.get("/businesses", async (req, res): Promise<void> => {
  const parsed = ListBusinessesQueryParams.strict().safeParse(req.query);
  const maxPrice = req.query.maxPriceCents;
  if (!parsed.success || (maxPrice !== undefined && (typeof maxPrice !== "string" || !/^\d+$/.test(maxPrice)))) {
    res.status(400).json({ error: "Ungültige Suchparameter.", code: "INVALID_INPUT" });
    return;
  }
  const { date, ...filters } = parsed.data;
  if (date !== undefined && (typeof req.query.date !== "string" || !z.iso.date().safeParse(date).success)) {
    res.status(400).json({ error: "Ungültiges Buchungsdatum.", code: "INVALID_INPUT" });
    return;
  }
  res.json(ListBusinessesResponse.parse(date ? await findBusinessesWithAvailability(filters, date) : await findPublicBusinesses(filters)));
});

router.post("/businesses/nearby", async (req, res) => {
  const { date, latitude, longitude, radiusKm, ...filters } = input(z.strictObject({
    ...ListBusinessesQueryParams.shape,
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    radiusKm: z.number().int().min(1).max(100),
  }), req.body);
  if (date && !z.iso.date().safeParse(date).success) {
    res.status(400).json({ error: "Ungültiges Buchungsdatum.", code: "INVALID_INPUT" });
    return;
  }
  const geoFilters = { ...filters, near: { latitude, longitude, radiusKm } };
  const rows = date ? await findBusinessesWithAvailability(geoFilters, date) : await findPublicBusinesses(geoFilters);
  const publicRows = ListBusinessesResponse.parse(rows);
  res.setHeader("Cache-Control", "no-store");
  res.json(publicRows.map((row, index) => ({ ...row, distanceKm: rows[index]!.distanceKm })));
});

router.get("/businesses/:slug", async (req, res): Promise<void> => {
  const parsed = GetBusinessParams.safeParse(req.params);
  const maxPrice = req.query.maxPriceCents;
  if (!parsed.success || (maxPrice !== undefined && (typeof maxPrice !== "string" || !/^\d+$/.test(maxPrice)))) {
    res.status(400).json({ error: "Ungültige Profiladresse.", code: "INVALID_INPUT" });
    return;
  }
  const business = await findPublicBusiness(parsed.data.slug);
  if (!business) {
    res.status(404).json({ error: "Dieses Studio wurde nicht gefunden.", code: "NOT_FOUND" });
    return;
  }
  res.json(GetBusinessResponse.parse(business));
});

router.get("/businesses/:slug/reviews", async (req, res) => {
  const params = GetBusinessParams.safeParse(req.params);
  const query = z.strictObject({
    sort: z.enum(["newest", "highest", "lowest"]).default("newest"),
    offset: z.string().regex(/^\d{1,5}$/).default("0").transform(Number),
  }).safeParse(req.query);
  if (!params.success || !query.success) {
    res.status(400).json({ error: "Ungültige Bewertungsabfrage.", code: "INVALID_INPUT" });
    return;
  }
  const result = await findPublicReviews(params.data.slug, query.data.sort, query.data.offset);
  if (!result) {
    res.status(404).json({ error: "Dieses Studio wurde nicht gefunden.", code: "NOT_FOUND" });
    return;
  }
  res.json(result);
});

router.get("/marketplace/summary", async (_req, res): Promise<void> => {
  res.json(GetMarketplaceSummaryResponse.parse(await catalogSummary()));
});

export default router;

import { loadTariffAccess, requireSaasFeature } from "../services/saas-entitlements";
import { rateLimit } from "express-rate-limit";
import { Router, type IRouter } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { bookingBundles, db, locations, posVouchers } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAuthentication, requireAccountDomain, requireOrganization } from "../middlewares/authentication";
import { loadPublicBookingBundle } from "../services/booking-bundle";
import { quoteSelection } from "../services/booking-quote";
import { eligibleVoucher, voucherBalance, voucherCodeInput } from "../services/voucher-eligibility";
import { publicLocation } from "../services/marketplace-visibility";

export const bookingBundlesRouter: IRouter = Router();
const management = "/organizations/:organizationId/booking-bundles";
const listing = "/businesses/:slug/booking-bundles";
const fields = { id: bookingBundles.id, name: bookingBundles.name, description: bookingBundles.description,
  priceCents: bookingBundles.priceCents, locationId: bookingBundles.locationId, active: bookingBundles.active };
const terms = z.strictObject({
  name: z.string().trim().min(1).max(120), description: z.string().trim().max(800).default(""),
  priceCents: z.number().int().min(1).max(10000000),
  items: z.array(z.strictObject({ serviceId: z.uuid(), variantId: z.uuid().optional() })).min(2).max(8)
    .refine((items) => new Set(items.map(({ serviceId }) => serviceId)).size >= 2, "Wähle mindestens zwei verschiedene Leistungen."),
});
const unavailable = () => new HttpError(404, "Leistungspaket nicht verfügbar.");
// Check the small ordered selection in one query. Expired variants and hidden
// services must disappear from the public listing even after publication.
const canBookAll = sql`not exists (
  select 1 from jsonb_array_elements(${bookingBundles.items}) as part(item)
  left join services s on s.id = (part.item ->> 'serviceId')::uuid and s.location_id = ${locations.id}
    and s.published and s.online_booking and not s.archived
  left join service_variants v on v.id = (part.item ->> 'variantId')::uuid and v.service_id = s.id and not v.archived
  where s.id is null or (part.item ? 'variantId' and v.id is null)
)`;

bookingBundlesRouter.use(management, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));
bookingBundlesRouter.get(management, async (req, res) => {
  res.json(await db.select({ ...fields, items: bookingBundles.items }).from(bookingBundles)
    .innerJoin(locations, eq(bookingBundles.locationId, locations.id))
    .where(eq(locations.organizationId, tenantId(req))).orderBy(asc(bookingBundles.name), asc(bookingBundles.id)));
});
bookingBundlesRouter.post(management, requireSaasFeature("bundleSales"), async (req, res) => {
  const { locationId, ...data } = input(terms.extend({ locationId: z.uuid() }), req.body);
  const orgId = tenantId(req);
  const created = await db.transaction(async (tx) => {
    const [location] = await tx.select({ slug: locations.slug }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, orgId))).for("share");
    if (!location) throw unavailable();
    await quoteSelection(tx, location.slug, data.items, true);
    const [bundle] = await tx.insert(bookingBundles).values({ ...data, locationId }).returning();
    return bundle;
  });
  res.status(201).json(created);
});
bookingBundlesRouter.put(management + "/:id", requireSaasFeature("bundleSales"), async (req, res) => {
  const id = uuid(req.params.id);
  const update = input(z.union([terms, z.strictObject({ active: z.boolean() })]), req.body);
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ slug: locations.slug, items: bookingBundles.items, active: bookingBundles.active }).from(bookingBundles)
      .innerJoin(locations, eq(bookingBundles.locationId, locations.id))
      .where(and(eq(bookingBundles.id, id), eq(locations.organizationId, tenantId(req))))
      .for("update", { of: bookingBundles });
    if (!row) throw unavailable();
    if ("active" in update) {
      if (update.active) await quoteSelection(tx, row.slug, row.items);
    } else {
      await quoteSelection(tx, row.slug, update.items, !row.active);
    }
    await tx.update(bookingBundles).set(update).where(eq(bookingBundles.id, id));
  });
  res.status(204).end();
});

bookingBundlesRouter.get(listing, async (req, res) => {
  const slug = input(z.string().min(1).max(200), req.params.slug);
  const rows = await db.select({ ...fields, organizationId: locations.organizationId }).from(bookingBundles)
    .innerJoin(locations, eq(bookingBundles.locationId, locations.id))
    .where(and(eq(locations.slug, slug), publicLocation, eq(bookingBundles.active, true), canBookAll))
    .orderBy(asc(bookingBundles.name), asc(bookingBundles.id)).limit(50);
  const allowed = rows[0] && (await loadTariffAccess(rows[0].organizationId)).entitlements.bundleSales !== "upgrade";
  res.json(allowed ? rows.map(({ organizationId: _organizationId, ...row }) => row) : []);
});
bookingBundlesRouter.get(listing + "/:id/quote", async (req, res) => {
  const slug = input(z.string().min(1).max(200), req.params.slug);
  const id = uuid(req.params.id);
  const quote = await db.transaction(async (tx) => {
    const bundle = await loadPublicBookingBundle(tx, slug, id);
    const selection = await quoteSelection(tx, slug, bundle.items);
    const comparisonCents = bundle.differentialPricing ? null : selection.priceCents;
    return {
      id: bundle.id, priceCents: bundle.priceCents, comparisonCents,
      savingsCents: comparisonCents != null && comparisonCents > bundle.priceCents ? comparisonCents - bundle.priceCents : null,
      durationMinutes: selection.durationMinutes, occupiedMinutes: selection.occupiedMinutes,
      items: selection.items.map(({ serviceId, variantId, name, variantName, durationMinutes, priceCents }) => ({
        serviceId, variantId, name, variantName, durationMinutes, priceCents: bundle.differentialPricing ? null : priceCents,
      })),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.setHeader("Cache-Control", "no-store").json(quote);
});

bookingBundlesRouter.post(listing + "/:id/voucher-preview", requireAuthentication, requireAccountDomain("consumer"),
  rateLimit({
    windowMs: 60_000, limit: 8, keyGenerator: (req) => req.identity!.id,
    message: { code: "RATE_LIMITED", error: "Bitte warte einen Moment, bevor du weitere Gutscheine prüfst." },
  }),
  async (req, res) => {
    const slug = input(z.string().min(1).max(200), req.params.slug);
    const id = uuid(req.params.id);
    const { code, expectedPriceCents } = input(z.strictObject({
      code: voucherCodeInput, expectedPriceCents: z.number().int().min(1).max(10000000),
    }), req.body);
    const userId = req.identity!.id;
    const preview = await db.transaction(async (tx) => {
      const bundle = await loadPublicBookingBundle(tx, slug, id);
      if (bundle.priceCents !== expectedPriceCents) throw new HttpError(409, "Der Paketpreis hat sich geändert. Prüfe den Termin erneut.", "BUNDLE_PRICE_CHANGED");
      await quoteSelection(tx, slug, bundle.items);
      const [voucher] = await tx.select({ isGift: posVouchers.isGift, value: voucherBalance }).from(posVouchers)
        .where(eligibleVoucher(tx, bundle.organizationId, code, userId));
      if (!voucher) throw new HttpError(404, "Gutschein nicht verfügbar.", "VOUCHER_UNAVAILABLE");
      const discountCents = Math.min(bundle.priceCents, voucher.value);
      return {
        currency: "EUR", priceCents: bundle.priceCents, discountCents,
        dueCents: bundle.priceCents - discountCents,
        remainingGiftCents: voucher.isGift ? voucher.value - discountCents : null,
      };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    res.setHeader("Cache-Control", "no-store");
    res.json(preview);
  });

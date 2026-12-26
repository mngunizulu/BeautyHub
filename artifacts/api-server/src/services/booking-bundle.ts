import { loadTariffAccess } from "./saas-entitlements";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { bookingBundles, locations } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import type { BookingTransaction } from "./booking-quote";
import { publicLocation } from "./marketplace-visibility";

export async function loadPublicBookingBundle(tx: BookingTransaction, slug: string, id: string, lock = false) {
  const lookup = tx.select({ id: bookingBundles.id, name: bookingBundles.name, priceCents: bookingBundles.priceCents,
    items: bookingBundles.items, organizationId: locations.organizationId, differentialPricing: locations.differentialPricing })
    .from(bookingBundles).innerJoin(locations, eq(bookingBundles.locationId, locations.id))
    .where(and(eq(bookingBundles.id, id), eq(locations.slug, slug), publicLocation, eq(bookingBundles.active, true)));
  const [bundle] = await (lock ? lookup.for("share", { of: bookingBundles }) : lookup);
  if (!bundle || (await loadTariffAccess(bundle.organizationId, tx)).entitlements.bundleSales === "upgrade") throw new HttpError(404, "Leistungspaket nicht verfügbar.");
  const version = createHash("sha256").update(JSON.stringify([
    bundle.id, bundle.name, bundle.priceCents, bundle.items.map(({ serviceId, variantId }) => [serviceId, variantId ?? null]),
  ])).digest("hex");
  return { ...bundle, version };
}

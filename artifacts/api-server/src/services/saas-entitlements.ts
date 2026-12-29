import { and, count, eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import { db, employees, locations, organizations, saasPlans, saasSubscriptions, tariffCatalog, type TariffConfiguration } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { tenantId } from "../lib/input";
import { effectiveSaasState, effectiveSaasSubscription, locationWithinSaasPlan } from "./saas-subscriptions";
import { defaultTariffs, tariffCodes, tariffFeatures } from "./tariff-catalog";
import type { BookingTransaction } from "./booking-quote";

export type TariffFeature = typeof tariffFeatures[number][0];
type Access = "included" | "legacy" | "upgrade";
type Subscription = typeof saasSubscriptions.$inferSelect;
const legacyFeatures = new Set<TariffFeature>(["marketingCampaigns", "loyaltyProgram", "staffAnalytics", "multiLocationAnalytics", "advancedCrmFilters"]);

function effectiveCode(subscription: Subscription | null, demoAccessEndsAt?: Date | null, pending = false, demoPlan?: typeof tariffCodes[number] | null) {
  if (pending) return null;
  if (demoAccessEndsAt && demoAccessEndsAt > new Date()) return demoPlan ?? "business_pro";
  const current = subscription ? effectiveSaasSubscription(subscription) : null;
  return current && ["active", "trial"].includes(effectiveSaasState(current))
    ? tariffCodes.find((code) => code === current.planCode) ?? null : null;
}

export function saasEntitlements(legacy: boolean, subscription: Subscription | null,
  demoAccessEndsAt?: Date | null, catalog = defaultTariffs, pending = false, demoPlan?: typeof tariffCodes[number] | null) {
  const code = effectiveCode(subscription, demoAccessEndsAt, pending, demoPlan);
  const enabled = new Set(code ? catalog[code].enabled : []);
  return Object.fromEntries(tariffFeatures.map(([id, , , minimum]) => [
    id, minimum === 0 || enabled.has(id) ? "included" : !pending && legacy && legacyFeatures.has(id) ? "legacy" : "upgrade",
  ])) as Record<TariffFeature, Access>;
}

export async function loadTariffAccess(organizationId: string, database: Pick<BookingTransaction, "select"> = db) {
  const [entry] = await database.select({
    legacy: organizations.keepsLegacyFeatures, pending: organizations.firstPaymentPending, demo: organizations.demoAccessEndsAt, demoPlan: organizations.demoPlanCode,
    subscription: saasSubscriptions, contractLocationLimit: organizations.contractLocationLimit, published: tariffCatalog.published,
  }).from(organizations).leftJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
    .leftJoin(tariffCatalog, eq(tariffCatalog.id, 1)).where(eq(organizations.id, organizationId));
  const catalog: TariffConfiguration = entry?.published ?? defaultTariffs;
  const code = effectiveCode(entry?.subscription ?? null, entry?.demo, entry?.pending, entry?.demoPlan);
  const subscription = entry?.subscription ? effectiveSaasSubscription(entry.subscription) : null;
  const locationCode = entry?.demoPlan && entry.demo && +entry.demo > Date.now() ? entry.demoPlan : tariffCodes.find((plan) => plan === subscription?.planCode);
  return { catalog, code, periodEndsAt: subscription?.periodEndsAt, locationCode, contractLocationLimit: entry?.subscription?.planCode === locationCode ? entry?.contractLocationLimit : null, entitlements: saasEntitlements(entry?.legacy ?? false,
    entry?.subscription ?? null, entry?.demo, catalog, entry?.pending, entry?.demoPlan) };
}

export async function loadSaasEntitlements(organizationId: string) {
  return (await loadTariffAccess(organizationId)).entitlements;
}

export function assertTariffAccess(access: Record<TariffFeature, Access>, feature: TariffFeature) {
  if (access[feature] === "upgrade") {
    const label = tariffFeatures.find(([id]) => id === feature)![1];
    throw new HttpError(403, `${label} ist im aktuellen Tarif nicht freigeschaltet.`, "SAAS_FEATURE_REQUIRED");
  }
}

export function requireSaasFeature(feature: TariffFeature): RequestHandler {
  return async (req, _res, next) => {
    assertTariffAccess(await loadSaasEntitlements(tenantId(req)), feature);
    next();
  };
}

export async function assertProfileCapacity(tx: BookingTransaction, organizationId: string) {
  // Serialize all profile creation paths for an organization, including simultaneous requests.
  await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).for("update");
  const { catalog, code } = await loadTariffAccess(organizationId, tx);
  const limit = catalog[code ?? "starter"].profileLimit;
  if (limit === null) return;
  const [total] = await tx.select({ value: count() }).from(employees).where(eq(employees.organizationId, organizationId));
  if ((total?.value ?? 0) >= limit) throw new HttpError(403, "Das Tariflimit für Mitarbeitendenprofile ist erreicht.", "SAAS_PROFILE_LIMIT");
}

export async function workspaceTariffAccess(organizationId: string) {
  const [access, plans, counts, branches] = await Promise.all([
    loadTariffAccess(organizationId), db.select().from(saasPlans),
    db.select({ value: count() }).from(employees).where(eq(employees.organizationId, organizationId)),
    db.select({ value: count() }).from(locations).where(and(eq(locations.organizationId, organizationId), locationWithinSaasPlan())),
  ]);
  const rank = access.code ? tariffCodes.indexOf(access.code) : -1;
  return {
    entitlements: access.entitlements, profileCount: counts[0]?.value ?? 0,
    locationCount: branches[0]?.value ?? 0,
    locationLimit: access.contractLocationLimit ?? plans.find((plan) => plan.code === access.locationCode)?.locationLimit ?? null,
    profileLimit: access.catalog[access.code ?? "starter"].profileLimit,
    plans: tariffCodes.flatMap((code, index) => {
      const plan = plans.find((item) => item.code === code);
      return plan ? [{ ...plan, ...access.catalog[code], upgrade: index > rank }] : [];
    }),
  };
}

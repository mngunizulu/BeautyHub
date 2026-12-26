import { eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import { db, organizations, saasSubscriptions } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { tenantId } from "../lib/input";
import { effectiveSaasState, effectiveSaasSubscription } from "./saas-subscriptions";

const _featureNames = ["marketingCampaigns", "loyaltyProgram", "staffAnalytics", "advancedExports", "multiLocationAnalytics", "staffCrmDelegation", "advancedCrmFilters"] as const;
type Feature = typeof _featureNames[number];
type Subscription = typeof saasSubscriptions.$inferSelect;

export function saasEntitlements(keepsLegacyFeatures: boolean, subscription: Subscription | null, demoAccessEndsAt?: Date | null) {
  subscription = subscription ? effectiveSaasSubscription(subscription) : null;
  const state = subscription ? effectiveSaasState(subscription) : null;
  const included = Boolean(demoAccessEndsAt && demoAccessEndsAt > new Date()) || (state === "active" || state === "trial")
    && (subscription?.planCode === "professional" || subscription?.planCode === "business_pro" || subscription?.planCode === "enterprise");
  return featureAccess(included, keepsLegacyFeatures);
}

export function featureAccess(included: boolean, keepsLegacyFeatures = false) {
  const access = included ? "included" : keepsLegacyFeatures ? "legacy" : "upgrade";
  return { marketingCampaigns: access, loyaltyProgram: access, staffAnalytics: access, advancedExports: included ? "included" : "upgrade", multiLocationAnalytics: access, advancedCrmFilters: access, staffCrmDelegation: included ? "included" : "upgrade" } as const;
}

export async function loadSaasEntitlements(organizationId: string) {
  const [entry] = await db.select({
    keepsLegacyFeatures: organizations.keepsLegacyFeatures, firstPaymentPending: organizations.firstPaymentPending, demoAccessEndsAt: organizations.demoAccessEndsAt, subscription: saasSubscriptions,
  }).from(organizations).leftJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
    .where(eq(organizations.id, organizationId));
  return entry?.firstPaymentPending ? saasEntitlements(false, null) : saasEntitlements(entry?.keepsLegacyFeatures ?? false, entry?.subscription ?? null, entry?.demoAccessEndsAt);
}

export function requireSaasFeature(feature: Feature): RequestHandler {
  return async (req, _res, next) => {
    const entitlements = await loadSaasEntitlements(tenantId(req));
    if (entitlements[feature] === "upgrade") {
      throw new HttpError(403, "Diese Funktion erfordert einen aktiven Professional- oder Enterprise-Tarif.", "SAAS_FEATURE_REQUIRED");
    }
    next();
  };
}

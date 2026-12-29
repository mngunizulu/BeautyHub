import { randomUUID } from "node:crypto";
import { and, count, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import { HttpError } from "../lib/http-error";
import { db, locations, organizations, saasChanges, saasPlans, saasSubscriptions } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export const saasDay = 86400000;
export const saasPlanRank = ["starter", "professional", "business_pro", "enterprise"] as const;

export const locationWithinSaasPlan = (now = new Date()) =>
  or(isNull(locations.newBookingsBlockedAt), gt(locations.newBookingsBlockedAt, now));

export function effectiveSaasSubscription(subscription: typeof saasSubscriptions.$inferSelect, now = new Date()) {
  if (!subscription.pendingPlanCode || subscription.periodEndsAt > now) return subscription;
  return { ...subscription, planCode: subscription.pendingPlanCode, pendingPlanCode: null,
    state: "active" as const, periodEndsAt: new Date(+subscription.periodEndsAt + 30 * saasDay) };
}

export async function applyDueSaasDowngrade(tx: BookingTransaction, organizationId: string, now = new Date()) {
  const [stored] = await tx.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, organizationId));
  if (!stored) return undefined;
  const current = effectiveSaasSubscription(stored, now);
  if (current !== stored) {
    await tx.update(saasSubscriptions).set({
      planCode: current.planCode, state: current.state, periodEndsAt: current.periodEndsAt, pendingPlanCode: null,
    }).where(eq(saasSubscriptions.organizationId, organizationId));
    await tx.update(organizations).set({ contractLocationLimit: null }).where(eq(organizations.id, organizationId));
  }
  return current;
}

export async function clearPendingSaasDowngrade(tx: BookingTransaction, current: typeof saasSubscriptions.$inferSelect | undefined) {
  if (!current?.pendingPlanCode) return;
  await tx.update(locations).set({ newBookingsBlockedAt: null }).where(and(
    eq(locations.organizationId, current.organizationId), eq(locations.newBookingsBlockedAt, current.periodEndsAt),
  ));
}

export async function applyDueSaasDowngrades() {
  const due = await db.select({ id: saasSubscriptions.organizationId }).from(saasSubscriptions)
    .where(and(isNotNull(saasSubscriptions.pendingPlanCode), lte(saasSubscriptions.periodEndsAt, new Date())))
    .orderBy(saasSubscriptions.periodEndsAt).limit(25);
  for (const { id } of due) {
    await db.transaction(async (tx) => {
      await lockSaasOrganization(tx, id);
      await applyDueSaasDowngrade(tx, id);
    });
  }
}

export function effectiveSaasState(subscription: typeof saasSubscriptions.$inferSelect, now = new Date()): typeof saasSubscriptions.$inferSelect.state | "expired" {
  if (subscription.state === "cancelled" || subscription.cancelAtPeriodEnd && subscription.periodEndsAt <= now) return "cancelled";
  return subscription.periodEndsAt <= now ? "expired" : subscription.state;
}

export async function startSaasTrial(tx: BookingTransaction, organizationId: string) {
  const [plan] = await tx.select().from(saasPlans).where(eq(saasPlans.code, "professional"));
  if (!plan) throw new Error("Missing Professional SaaS plan");
  if (!plan.trialDays) {
    await tx.insert(saasSubscriptions).values({ organizationId, planCode: "starter", state: "active", periodEndsAt: new Date() });
    return;
  }
  const periodEndsAt = new Date(Date.now() + plan.trialDays * saasDay);
  const planCode = plan.code;
  await tx.insert(saasSubscriptions).values({ organizationId, planCode, state: "trial", periodEndsAt });
  await tx.insert(saasChanges).values({ organizationId, planCode, requestId: randomUUID(), action: "trial", amountCents: 0, periodEndsAt });
}

export async function lockSaasOrganization(tx: BookingTransaction, organizationId: string) {
  await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).for("update");
}

export function canAddSaasLocation(state: ReturnType<typeof effectiveSaasState>, total: number, limit: number) {
  return (state === "active" || state === "trial") && total < limit;
}

export async function requireLocationCapacity(tx: BookingTransaction, organizationId: string) {
  await lockSaasOrganization(tx, organizationId);
  await applyDueSaasDowngrade(tx, organizationId);
  const [business] = await tx.select({ pending: organizations.firstPaymentPending, demoPlan: organizations.demoPlanCode, demoEnds: organizations.demoAccessEndsAt, demoOnly: organizations.demoApplicationOnly, contractLocationLimit: organizations.contractLocationLimit }).from(organizations).where(eq(organizations.id, organizationId));
  if (business?.pending) throw new HttpError(409, "Weitere Standorte sind nach bestätigter Erstzahlung möglich.", "FIRST_PAYMENT_PENDING");
  if (business?.demoPlan && business.demoEnds && +business.demoEnds > Date.now()) {
    const [plan] = await tx.select({ limit: saasPlans.locationLimit }).from(saasPlans).where(eq(saasPlans.code, business.demoPlan));
    const [usage] = await tx.select({ total: count() }).from(locations).where(and(eq(locations.organizationId, organizationId), locationWithinSaasPlan()));
    if (plan && (usage?.total ?? 0) < plan.limit) return;
    throw new HttpError(409, "Das Standortlimit des Demo-Pakets ist erreicht.", "SAAS_LOCATION_LIMIT");
  }
  if (business?.demoOnly) throw new HttpError(409, "Die Demo ist abgelaufen.", "DEMO_EXPIRED");
  const [entry] = await tx.select({ subscription: saasSubscriptions, limit: saasPlans.locationLimit })
    .from(saasSubscriptions).innerJoin(saasPlans, eq(saasPlans.code, saasSubscriptions.planCode))
    .where(eq(saasSubscriptions.organizationId, organizationId));
  if (!entry) return;
  const state = effectiveSaasState(entry.subscription);
  const [usage] = await tx.select({ total: count() }).from(locations).where(and(eq(locations.organizationId, organizationId), locationWithinSaasPlan()));
  if (entry.subscription.pendingPlanCode) {
    const [target] = await tx.select({ limit: saasPlans.locationLimit }).from(saasPlans).where(eq(saasPlans.code, entry.subscription.pendingPlanCode));
    const [remaining] = await tx.select({ total: count() }).from(locations).where(and(eq(locations.organizationId, organizationId), locationWithinSaasPlan(entry.subscription.periodEndsAt)));
    if (!target || (remaining?.total ?? 0) >= target.limit) throw new HttpError(409, "Die Standortkapazität des vorgemerkten Tarifs ist ausgeschöpft.", "SAAS_LOCATION_LIMIT");
  }
  if (!canAddSaasLocation(state, usage?.total ?? 0, business?.contractLocationLimit ?? entry.limit)) {
    throw new HttpError(409, "Der aktuelle Tarif erlaubt keinen zusätzlichen Standort.", "SAAS_LOCATION_LIMIT");
  }
}

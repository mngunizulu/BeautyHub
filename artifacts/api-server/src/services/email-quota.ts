import { and, eq, sql } from "drizzle-orm";
import { db, emailQuotaUsage } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";
import { loadTariffAccess } from "./saas-entitlements";

export async function quotaPeriod(organizationId: string, database: Pick<BookingTransaction, "select">, now: Date) {
  const { catalog, code, periodEndsAt } = await loadTariffAccess(organizationId, database);
  const limit = catalog[code ?? "starter"].emailLimit;
  const end = periodEndsAt && periodEndsAt > now ? periodEndsAt
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { limit, periodEndsAt: end, active: !!code && !!periodEndsAt && periodEndsAt > now };
}

function scope(organizationId: string, periodEndsAt: Date) {
  return and(eq(emailQuotaUsage.organizationId, organizationId), eq(emailQuotaUsage.periodEndsAt, periodEndsAt));
}

export async function emailQuotaView(organizationId: string, now = new Date()) {
  const period = await quotaPeriod(organizationId, db, now);
  const [usage] = await db.select().from(emailQuotaUsage).where(scope(organizationId, period.periodEndsAt));
  const essential = usage?.essential ?? 0;
  const optional = usage?.optional ?? 0;
  const used = essential + optional;
  const essentialOverage = usage?.essentialOverage ?? 0;
  const addonUnits = usage?.addonUnits ?? 0;
  const limit = period.limit === null ? null : period.limit + addonUnits;
  return { ...period, baseLimit: period.limit, limit, addonUnits, used, essential, optional, essentialOverage,
    remaining: limit === null ? null : Math.max(0, limit - used + essentialOverage) };
}

/** A single bucket lock makes the check and successful-send accounting atomic across workers. */
export async function lockEmailQuota(tx: BookingTransaction, organizationId: string, now = new Date()) {
  const period = await quotaPeriod(organizationId, tx, now);
  const bucket = { organizationId, periodEndsAt: period.periodEndsAt };
  await tx.insert(emailQuotaUsage).values(bucket).onConflictDoNothing();
  const where = scope(organizationId, period.periodEndsAt);
  const [usage] = await tx.select().from(emailQuotaUsage).where(where).for("update");
  const used = usage!.essential + usage!.optional;
  const remaining = period.limit === null ? null : Math.max(0, period.limit + usage!.addonUnits - used + usage!.essentialOverage);
  return {
    ...period,
    canSendOptional: (count = 1) => remaining === null || count <= remaining,
    recordOptional: (count = 1) => tx.update(emailQuotaUsage)
      .set({ optional: sql`${emailQuotaUsage.optional} + ${count}` }).where(where),
    recordEssential: () => tx.update(emailQuotaUsage).set({
      essential: sql`${emailQuotaUsage.essential} + 1`,
      essentialOverage: sql`${emailQuotaUsage.essentialOverage} + ${remaining === 0 ? 1 : 0}`,
    }).where(where),
  };
}

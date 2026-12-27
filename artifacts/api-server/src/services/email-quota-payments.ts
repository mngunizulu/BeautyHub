import { and, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, emailQuotaPayments as payments, emailQuotaUsage as usage, organizations } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { quotaPeriod } from "./email-quota";
import { lockSaasOrganization } from "./saas-subscriptions";
import { sandbox, stripeRequest, stripeTestConfig } from "./stripe-test";

export const emailAddons = [{ units: 500, cents: 500 }, { units: 1500, cents: 1200 }, { units: 5000, cents: 3000 }];
export const minimumOverageCents = 50;
export const quotaSessionId = z.string().regex(/^cs_test_[A-Za-z0-9]+$/).max(200);
const session = sandbox.extend({
  id: quotaSessionId, mode: z.literal("payment"), status: z.enum(["open", "complete", "expired"]),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]), amount_total: z.number().int(),
  currency: z.literal("eur"), url: z.string().nullish(),
  metadata: z.object({ bookity_email_quota: z.uuid() }),
});
type Session = z.infer<typeof session>;
type Payment = typeof payments.$inferSelect;
export type QuotaPurchase = { kind: "addon"; units: number; expectedCents: number; requestId: string }
  | { kind: "overage"; expectedCents: number; requestId: string };

export function localEmailBillingConfig() {
  if (process.env.BEAUTYHUB_STRIPE_TEST_EMAIL_BILLING !== "1") return undefined;
  const config = stripeTestConfig();
  return config && ["localhost", "127.0.0.1"].includes(config.origin.hostname) ? config : undefined;
}

const unbilled = (organizationId: string, now: Date) => and(eq(usage.organizationId, organizationId),
  lte(usage.periodEndsAt, now), gt(usage.essentialOverage, 0), isNull(usage.overagePaymentId));

export async function emailBillingView(organizationId: string, now = new Date()) {
  const [unpaid, history, period] = await Promise.all([
    db.select({ cents: sql<number>`coalesce(sum(${usage.essentialOverage}), 0)::int` }).from(usage).where(unbilled(organizationId, now)),
    db.select({ id: payments.id, kind: payments.kind, units: payments.units, amountCents: payments.amountCents,
      status: payments.status, createdAt: payments.createdAt, periodEndsAt: payments.periodEndsAt, paidAt: payments.paidAt })
      .from(payments).where(eq(payments.organizationId, organizationId)).orderBy(desc(payments.createdAt)).limit(20),
    quotaPeriod(organizationId, db, now),
  ]);
  return { enabled: !!localEmailBillingConfig(), canBuyAddon: period.active && period.limit !== null &&
    +period.periodEndsAt - +now > 31 * 60000, addons: emailAddons, minimumOverageCents,
    unbilledCents: unpaid[0]?.cents ?? 0, history };
}

function requireConfig() {
  const config = localEmailBillingConfig();
  if (!config) throw new HttpError(503, "E-Mail-Abrechnung ist in dieser lokalen Stripe-Testumgebung nicht aktiviert.");
  return config;
}

function checkoutLink(url: string | null | undefined) {
  if (!url) throw new HttpError(502, "Stripe hat keinen Checkout-Link geliefert.");
  const target = new URL(url);
  if (target.origin !== "https://checkout.stripe.com" || target.username || target.password)
    throw new HttpError(502, "Ungültiger Stripe-Checkout-Link.");
  return target.href;
}

export async function beginEmailCheckout(organizationId: string, actorId: string, data: QuotaPurchase) {
  requireConfig();
  const order = await db.transaction(async (tx) => {
    await lockSaasOrganization(tx, organizationId);
    const [existing] = await tx.select().from(payments)
      .where(and(eq(payments.organizationId, organizationId), eq(payments.requestId, data.requestId)));
    if (existing) {
      if (existing.kind !== data.kind || existing.amountCents !== data.expectedCents ||
        (data.kind === "addon" && data.units !== existing.units)) throw new HttpError(409, "Dieser Auftrag enthält andere Zahlungsdaten.");
      return existing;
    }
    const [business] = await tx.select().from(organizations).where(eq(organizations.id, organizationId));
    if (!business || business.firstPaymentPending || business.suspendedAt)
      throw new HttpError(409, "E-Mail-Abrechnung ist für diesen Betrieb nicht verfügbar.");
    const now = new Date();
    const maximumExpiry = +now + 2 * 3600000;
    if (data.kind === "addon") {
      const offer = emailAddons.find(({ units }) => units === data.units);
      if (!offer || offer.cents !== data.expectedCents) throw new HttpError(409, "Das Zusatzpaket oder der Preis wurde geändert.");
      const period = await quotaPeriod(organizationId, tx, now);
      if (!period.active || period.limit === null || +period.periodEndsAt - +now <= 31 * 60000)
        throw new HttpError(409, "Für diese Abrechnungsperiode kann kein Zusatzpaket mehr gekauft werden.");
      const [created] = await tx.insert(payments).values({ organizationId, actorId, requestId: data.requestId, kind: "addon",
        units: offer.units, amountCents: offer.cents, periodEndsAt: period.periodEndsAt,
        expiresAt: new Date(Math.min(maximumExpiry, +period.periodEndsAt)) }).returning();
      return created!;
    }
    const buckets = await tx.select({ count: usage.essentialOverage, period: usage.periodEndsAt }).from(usage).where(unbilled(organizationId, now)).for("update");
    const amount = buckets.reduce((total, bucket) => total + bucket.count, 0);
    if (amount < minimumOverageCents || amount > 99999999 || amount !== data.expectedCents)
      throw new HttpError(409, "Der offene Betrag hat sich geändert oder liegt unter dem Mindestbetrag von 0,50 €.");
    const [created] = await tx.insert(payments).values({ organizationId, actorId, requestId: data.requestId, kind: "overage",
      amountCents: amount, units: amount, expiresAt: new Date(maximumExpiry) }).returning();
    await tx.update(usage).set({ overagePaymentId: created!.id }).where(and(unbilled(organizationId, now), inArray(usage.periodEndsAt, buckets.map(({ period }) => period))));
    return created!;
  });
  return openEmailCheckout(order);
}

export async function resumeEmailCheckout(organizationId: string, id: string) {
  const [order] = await db.select().from(payments).where(and(eq(payments.id, id), eq(payments.organizationId, organizationId)));
  if (!order) throw new HttpError(404, "E-Mail-Zahlung nicht gefunden.");
  return openEmailCheckout(order);
}

async function openEmailCheckout(order: Payment) {
  const config = requireConfig();
  if (order.status !== "pending") return { id: order.id, status: order.status };
  if (!order.sessionId && +order.expiresAt - Date.now() <= 30 * 60000) {
    // Stripe requires at least 30 minutes at creation. A possibly created session is reconciled by return/webhook.
    throw new HttpError(409, "Dieser Checkout kann nicht neu geöffnet werden. Prüfe den Zahlungsstatus.");
  }
  const callback = new URL("/unternehmen/" + order.organizationId, config.origin);
  callback.searchParams.set("bereich", "organisation");
  const checkout = order.sessionId ? await stripeRequest("checkout/sessions/" + order.sessionId, session)
    : await stripeRequest("checkout/sessions", session, {
      mode: "payment", "managed_payments[enabled]": "false", "payment_method_types[0]": "card", locale: "de",
      "line_items[0][price_data][currency]": "eur", "line_items[0][quantity]": "1",
      "line_items[0][price_data][unit_amount]": String(order.amountCents),
      "line_items[0][price_data][product_data][name]": order.kind === "addon"
        ? "Bookity · " + order.units + " zusätzliche E-Mails" : "Bookity · E-Mail-Mehrverbrauch (" + order.units + " E-Mails)",
      "metadata[bookity_email_quota]": order.id, "invoice_creation[enabled]": "true",
      expires_at: String(Math.floor(+order.expiresAt / 1000)), cancel_url: callback.href,
      success_url: callback.href + "&quota_session={CHECKOUT_SESSION_ID}",
    }, "bookity-email-quota-" + order.id);
  const state = await reconcileEmailCheckout(checkout, order.organizationId);
  return { id: order.id, status: state, ...(state === "pending" && checkout.status === "open" ? { url: checkoutLink(checkout.url) } : {}) };
}

export async function refreshEmailCheckout(id: string, organizationId?: string) {
  requireConfig();
  return reconcileEmailCheckout(await stripeRequest("checkout/sessions/" + quotaSessionId.parse(id), session), organizationId);
}

async function reconcileEmailCheckout(checkout: Session, organizationId?: string) {
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(payments).where(eq(payments.id, checkout.metadata.bookity_email_quota)).for("update");
    if (!order || (organizationId && order.organizationId !== organizationId)) throw new HttpError(404, "E-Mail-Zahlung nicht gefunden.");
    if (checkout.amount_total !== order.amountCents || (order.sessionId && checkout.id !== order.sessionId))
      throw new HttpError(409, "Stripe-Zahlungsdaten stimmen nicht mit dem Auftrag überein.");
    if (order.status !== "pending") return order.status;
    if (checkout.status === "expired") {
      await tx.update(payments).set({ sessionId: checkout.id, status: "expired" }).where(eq(payments.id, order.id));
      if (order.kind === "overage") await tx.update(usage).set({ overagePaymentId: null }).where(eq(usage.overagePaymentId, order.id));
      return "expired";
    }
    if (checkout.status !== "complete" || checkout.payment_status !== "paid") {
      if (!order.sessionId) await tx.update(payments).set({ sessionId: checkout.id }).where(eq(payments.id, order.id));
      return "pending";
    }
    if (order.kind === "addon" && order.periodEndsAt) {
      await tx.insert(usage).values({ organizationId: order.organizationId, periodEndsAt: order.periodEndsAt, addonUnits: order.units })
        .onConflictDoUpdate({ target: [usage.organizationId, usage.periodEndsAt],
          set: { addonUnits: sql`${usage.addonUnits} + ${order.units}` } });
    }
    await tx.update(payments).set({ sessionId: checkout.id, status: "paid", paidAt: new Date() }).where(eq(payments.id, order.id));
    return "paid";
  });
}

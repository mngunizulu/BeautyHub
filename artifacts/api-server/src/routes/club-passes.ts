import { and, eq, isNull } from "drizzle-orm";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod/v4";
import { auditEvents, clubConnectAccounts, clubPassPayments as payments, customerClubs as clubs,
  customerClubMemberships as memberships, db, organizations, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAccountDomain, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import { clubPassConfig } from "../services/club-pass-config";
import { sandbox, stripeRequest, verifyStripeTestEvent } from "../services/stripe-test";

const admin = "/organizations/:organizationId/club-passes";
const customer = "/me/club-passes";
const accountId = z.string().regex(/^acct_[A-Za-z0-9]+$/);
const account = z.object({ id: accountId, charges_enabled: z.boolean(), payouts_enabled: z.boolean(), country: z.literal("DE") });
const sessionId = z.string().regex(/^cs_test_[A-Za-z0-9]+$/);
const checkout = sandbox.extend({
  id: sessionId, mode: z.literal("payment"), status: z.enum(["open", "complete", "expired"]),
  payment_status: z.string(), amount_total: z.number().int().nullable(), currency: z.string().nullable(),
  url: z.string().url().nullish(), metadata: z.object({ bookity_club_pass: z.uuid() }),
});
const missing = () => new HttpError(404, "Club-Pass oder Einladung nicht gefunden.");
function config() {
  const value = clubPassConfig();
  if (!value) throw new HttpError(503, "Club-Pässe sind nur in der eingerichteten lokalen Stripe-Sandbox verfügbar.");
  return value;
}
const limited = rateLimit({ windowMs: 60000, limit: 12, keyGenerator: (req) => req.identity!.id });
export const clubPassRouter = Router();
clubPassRouter.use(admin, requireAuthentication, requireOrganization, allowRoles("owner"));
clubPassRouter.use(customer, requireAuthentication, requireAccountDomain("consumer"));

async function connectRequest<T>(path: string, schema: z.ZodType<T>, body: object, key?: string) {
  const { key: secret } = config();
  const response = await fetch("https://api.stripe.com/v2/core/" + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json",
      "Stripe-Version": "2026-12-16.endive", ...(key ? { "Idempotency-Key": key } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(8000), redirect: "error",
  });
  const result = response.ok ? schema.safeParse(await response.json()) : null;
  if (!result?.success) throw new HttpError(502, "Stripe Connect konnte die Testanfrage nicht bestätigen.");
  return result.data;
}

async function connected(organizationId: string) {
  const [row] = await db.select().from(clubConnectAccounts).where(eq(clubConnectAccounts.organizationId, organizationId));
  return row ? stripeRequest("accounts/" + row.accountId, account) : null;
}

clubPassRouter.get(admin, async (req, res) => {
  const enabled = !!clubPassConfig();
  const vendor = enabled ? await connected(tenantId(req)) : null;
  res.json({ enabled, connected: !!vendor, ready: !!vendor?.charges_enabled && !!vendor.payouts_enabled });
});

clubPassRouter.post(admin + "/connect", limited, async (req, res) => {
  const { origin } = config();
  const orgId = tenantId(req);
  let vendor = await connected(orgId);
  if (!vendor) {
    const created = await connectRequest("accounts", sandbox.extend({ id: accountId }), {
      dashboard: "full", identity: { country: "DE" },
      defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
      metadata: { bookity_organization: orgId },
    }, "bookity-club-connect-" + orgId);
    await db.insert(clubConnectAccounts).values({ organizationId: orgId, accountId: created.id }).onConflictDoNothing();
    vendor = await connected(orgId);
  }
  if (!vendor) throw new HttpError(502, "Stripe-Händlerkonto fehlt.");
  const callback = new URL("/unternehmen/" + orgId + "?bereich=kunden", origin).href;
  const link = await connectRequest("account_links", z.object({ livemode: z.literal(false), url: z.url() }), {
    account: vendor.id, use_case: { type: "account_onboarding", account_onboarding: {
      refresh_url: callback, return_url: callback,
    } },
  });
  if (!["https://accounts.stripe.com", "https://connect.stripe.com"].includes(new URL(link.url).origin))
    throw new HttpError(502, "Stripe-Onboarding-Link ungültig.");
  res.json({ url: link.url });
});

const offerInput = z.strictObject({
  cents: z.number().int().min(50).max(10000000), days: z.number().int().min(1).max(3650),
  sellerName: z.string().trim().min(2).max(160), sellerAddress: z.string().trim().min(10).max(300),
  sellerEmail: z.email().max(254), benefits: z.string().trim().min(1).max(500),
});
clubPassRouter.put(admin + "/:clubId/offer", async (req, res) => {
  const orgId = tenantId(req), clubId = uuid(req.params.clubId);
  const { offer } = input(z.strictObject({ offer: offerInput.nullable() }), req.body);
  if (offer) {
    config();
    const vendor = await connected(orgId);
    if (!vendor?.charges_enabled || !vendor.payouts_enabled) throw new HttpError(409, "Schließe zuerst die Stripe-Freischaltung ab.");
  }
  await db.transaction(async (tx) => {
    const [org] = await tx.select({ id: organizations.id }).from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.suspendedAt))).for("update");
    if (!org) throw missing();
    const [updated] = await tx.update(clubs).set({ passOffer: offer })
      .where(and(eq(clubs.id, clubId), eq(clubs.organizationId, orgId))).returning({ id: clubs.id });
    if (!updated) throw missing();
    await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id,
      targetId: clubId, action: offer ? "customer.club.pass_enabled" : "customer.club.pass_disabled" });
  });
  res.status(204).end();
});

clubPassRouter.post(customer + "/:clubId/checkout", limited, async (req, res) => {
  const { origin } = config();
  const clubId = uuid(req.params.clubId), userId = req.identity!.id;
  const { expectedCents, expectedDays } = input(z.strictObject({
    expectedCents: z.number().int().positive(), expectedDays: z.number().int().positive(),
  }), req.body);
  const { payment, title } = await db.transaction(async (tx) => {
    const [club] = await tx.select().from(clubs).where(eq(clubs.id, clubId));
    if (!club) throw missing();
    const [org] = await tx.select({ id: organizations.id }).from(organizations)
      .where(and(eq(organizations.id, club.organizationId), isNull(organizations.suspendedAt))).for("update");
    const [active] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.externalIdentityId, req.identity!.externalIdentityId))).for("update");
    const [invitation] = await tx.select().from(memberships)
      .where(and(eq(memberships.clubId, clubId), eq(memberships.userId, userId))).for("update");
    if (!org || !active || invitation?.state !== "invited" || !invitation.passOffer) throw missing();
    if (invitation.passOffer.cents !== expectedCents || invitation.passOffer.days !== expectedDays)
      throw new HttpError(409, "Preis oder Laufzeit haben sich geändert. Bitte prüfe das Angebot erneut.");
    const [vendor] = await tx.select().from(clubConnectAccounts).where(eq(clubConnectAccounts.organizationId, club.organizationId));
    if (!vendor) throw new HttpError(409, "Dieser Betrieb kann noch keine Kartenzahlungen annehmen.");
    const [prior] = await tx.select().from(payments).where(eq(payments.invitationId, invitation.invitationId));
    if (prior) return { payment: prior, title: club.name };
    const [payment] = await tx.insert(payments).values({ invitationId: invitation.invitationId, userId, clubId,
      accountId: vendor.accountId, offer: invitation.passOffer }).returning();
    return { payment: payment!, title: club.name };
  });
  if (payment.state !== "pending" || +payment.createdAt + 20 * 3600000 < Date.now())
    throw new HttpError(409, "Der Zahlungsvorgang ist geschlossen. Bitte fordere bei Bedarf eine neue Einladung an.");
  if (payment.checkoutUrl) { res.json({ url: payment.checkoutUrl }); return; }
  const callback = new URL("/konto", origin).href;
  const result = await stripeRequest("checkout/sessions", checkout, {
    mode: "payment", "payment_method_types[0]": "card", "managed_payments[enabled]": "false",
    "line_items[0][price_data][currency]": "eur", "line_items[0][quantity]": "1",
    "line_items[0][price_data][unit_amount]": String(payment.offer.cents),
    "line_items[0][price_data][product_data][name]": title + " · " + payment.offer.days + " Tage",
    "line_items[0][price_data][product_data][description]": payment.offer.sellerName,
    "metadata[bookity_club_pass]": payment.id,
    success_url: callback + "?club_pass=" + payment.id + "&club_session={CHECKOUT_SESSION_ID}", cancel_url: callback,
  }, "bookity-club-pass-" + payment.id, payment.accountId);
  if (!result.url || new URL(result.url).origin !== "https://checkout.stripe.com") throw new HttpError(502, "Stripe-Testlink fehlt.");
  await db.update(payments).set({ checkoutSessionId: result.id, checkoutUrl: result.url }).where(eq(payments.id, payment.id));
  res.json({ url: result.url });
});

async function reconcile(payment: typeof payments.$inferSelect, session: z.infer<typeof checkout>) {
  if (session.metadata.bookity_club_pass !== payment.id || session.id !== payment.checkoutSessionId ||
      session.amount_total !== payment.offer.cents || session.currency !== "eur")
    throw new HttpError(409, "Stripe-Zahlung stimmt nicht mit dem Club-Pass überein.");
  if (session.status === "expired") {
    await db.update(payments).set({ state: "expired", checkoutUrl: null }).where(and(eq(payments.id, payment.id), eq(payments.state, "pending")));
    return "expired";
  }
  if (session.status !== "complete" || session.payment_status !== "paid") return "pending";
  return db.transaction(async (tx) => {
    const [club] = await tx.select().from(clubs).where(eq(clubs.id, payment.clubId));
    if (!club) throw missing();
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, club.organizationId)).for("update");
    if (payment.userId) await tx.select({ id: users.id }).from(users).where(eq(users.id, payment.userId)).for("update");
    const [current] = await tx.select().from(payments).where(eq(payments.id, payment.id)).for("update");
    if (!current) throw missing();
    if (current.state !== "pending") return current.state;
    const paidAt = new Date();
    const [active] = org && !org.suspendedAt && current.userId ? await tx.update(memberships).set({
      state: "active", updatedAt: paidAt, expiresAt: new Date(+paidAt + current.offer.days * 86400000),
    }).where(and(eq(memberships.clubId, club.id), eq(memberships.userId, current.userId),
      eq(memberships.invitationId, current.invitationId), eq(memberships.state, "invited"))).returning() : [];
    await tx.update(payments).set({ state: active ? "paid" : "review", paidAt, checkoutUrl: null }).where(eq(payments.id, current.id));
    if (active && current.userId) await tx.insert(auditEvents).values({ organizationId: club.organizationId,
      actorId: current.userId, targetId: current.id, action: "customer.club.pass_paid" });
    return active ? "paid" : "review";
  });
}

clubPassRouter.post(customer + "/:paymentId/complete", limited, async (req, res) => {
  config();
  const id = uuid(req.params.paymentId), userId = req.identity!.id;
  const { session } = input(z.strictObject({ session: sessionId.optional() }), req.body ?? {});
  const [payment] = await db.select().from(payments).where(and(eq(payments.id, id), eq(payments.userId, userId)));
  if (!payment || !payment.checkoutSessionId || session && payment.checkoutSessionId !== session) throw missing();
  const result = await stripeRequest("checkout/sessions/" + payment.checkoutSessionId, checkout, undefined, undefined, payment.accountId);
  res.json({ state: await reconcile(payment, result) });
});

clubPassRouter.post("/webhooks/stripe-test-club-passes", async (req, res) => {
  config();
  const secret = process.env.BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET;
  if (!secret?.startsWith("whsec_") || !Buffer.isBuffer(req.body)) throw missing();
  const event = verifyStripeTestEvent(req.body, req.get("stripe-signature") ?? "", secret);
  if (["checkout.session.completed", "checkout.session.expired"].includes(event.type)) {
    const eventAccount = accountId.parse((JSON.parse(req.body.toString("utf8")) as { account?: string }).account);
    const session = checkout.safeParse(event.data.object);
    if (session.success) {
      const [payment] = await db.select().from(payments).where(and(eq(payments.id, session.data.metadata.bookity_club_pass),
        eq(payments.accountId, eventAccount), eq(payments.checkoutSessionId, session.data.id)));
      if (payment) await reconcile(payment, session.data);
    }
  }
  res.status(204).end();
});

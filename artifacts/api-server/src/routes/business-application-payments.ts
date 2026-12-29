import { lockSaasOrganization } from "../services/saas-subscriptions";
import { stopLocalTestRenewals } from "../services/business-test-renewal";
import { scheduledBillingEnabled } from "../services/billing-schedule";
import { organizations, saasSubscriptions } from "@workspace/db";
import { localEmailBillingConfig, quotaSessionId, refreshEmailCheckout } from "../services/email-quota-payments";
import { localTestRenewalsEnabled } from "../services/business-test-renewal";
import { onboardingOffers } from "../services/onboarding-offers";
import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod/v4";
import { businessApplications as applications, businessApplicationEvents as events, businessApplicationPayments as payments, db } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { requireAuthentication } from "../middlewares/authentication";
import { recoverTestPayment, refreshTestPayment } from "../services/business-application-payment";
import { sandbox, stripeRequest, stripeTestConfig, verifyStripeTestEvent } from "../services/stripe-test";

const path = "/business-applications/:id/payment";
const setupSession = sandbox.extend({ id: z.string().regex(/^cs_test_[A-Za-z0-9]+$/),
  customer: z.string(), mode: z.literal("setup"), status: z.string(), setup_intent: z.string().nullable().optional(),
  metadata: z.object({ beautyhub_payment: z.uuid() }), url: z.string().nullable().optional() });
const setupIntent = sandbox.extend({ status: z.literal("succeeded"), customer: z.string(), payment_method: z.string() });
const providerMethod = sandbox.extend({ customer: z.string(), type: z.enum(["sepa_debit", "card"]) });
export const applicationPaymentsRouter = Router();
applicationPaymentsRouter.use(path, requireAuthentication);
applicationPaymentsRouter.get(path, async (req, res) => {
  const id = uuid(req.params.id);
  const userId = req.identity!.id;
  const [application] = await db.select({ initial: applications.initial, status: applications.status, enterpriseOffer: applications.enterpriseOffer }).from(applications)
    .where(and(eq(applications.id, id), eq(applications.businessUserId, userId)));
  if (!application) throw new HttpError(404, "Betriebsantrag nicht gefunden.");
  const [payment] = await db.select({ planCode: payments.planCode, amountCents: payments.amountCents,
    method: payments.method, status: payments.status, renewalConsentAt: payments.renewalConsentAt, scheduledBilling: payments.scheduledBilling,
    freePeriodEndsAt: payments.freePeriodEndsAt, firstDueAt: payments.firstDueAt, sepaNoticeSentAt: payments.sepaNoticeSentAt, subscriptionCancelledAt: payments.subscriptionCancelledAt }).from(payments).where(eq(payments.applicationId, id));
  const enabled = application.initial.plan !== "demo" && !!stripeTestConfig();
  const plans = enabled && application.status === "submitted" && !payment
    ? await onboardingOffers(application.enterpriseOffer) : [];
  res.json({ enabled, scheduledBillingAvailable: scheduledBillingEnabled(), renewalAvailable: localTestRenewalsEnabled(), plans, payment, applicationStatus: application.status });
});

applicationPaymentsRouter.post(path + "/setup", rateLimit({ windowMs: 3600000, limit: 12, keyGenerator: (req) => req.identity!.id }), async (req, res) => {
  const id = uuid(req.params.id);
  const user = req.identity!;
  const config = stripeTestConfig();
  if (!config) throw new HttpError(503, "Stripe-Testmodus ist nicht eingerichtet.");
  const data = input(z.strictObject({ requestId: z.uuid(), planCode: z.enum(["starter", "professional", "business_pro", "enterprise"]),
    expectedAmountCents: z.number().int().positive(), method: z.enum(["card", "sepa_debit"]),
    acceptFirstPaymentAfterApproval: z.literal(true), acceptScheduledBilling: z.literal(true).optional(), acceptTestRenewals: z.literal(true).optional() }), req.body);
  if (data.acceptTestRenewals && !localTestRenewalsEnabled()) {
    throw new HttpError(409, "Testverlängerungen sind hier deaktiviert.");
  }
  const payment = await db.transaction(async (tx) => {
    const [app] = await tx.select().from(applications).where(and(eq(applications.id, id), eq(applications.businessUserId, user.id))).for("update");
    if (!app || app.initial.plan === "demo" || app.status !== "submitted" || app.organizationId || user.deletionRequestedAt)
      throw new HttpError(409, "Die Einrichtung ist nur für einen eingereichten neuen Antrag verfügbar.");
    const [previous] = await tx.select().from(payments).where(eq(payments.applicationId, id));
    if (previous) {
      if (previous.status !== "setup" || previous.planCode !== data.planCode || previous.method !== data.method ||
          previous.amountCents !== data.expectedAmountCents || !!previous.renewalConsentAt !== !!data.acceptTestRenewals || previous.businessUserId !== user.id)
        throw new HttpError(409, "Für diesen Antrag ist bereits eine andere Zahlungseinrichtung vorhanden.");
      return previous;
    }
    const scheduledBilling = scheduledBillingEnabled();
    if (scheduledBilling && !data.acceptScheduledBilling) throw new HttpError(400, "Bitte bestätige zuerst die neue Abrechnungsregel.");
    const plan = (await onboardingOffers(app.enterpriseOffer, tx)).find(({ code }) => code === data.planCode);
    if (!plan || plan.amountCents !== data.expectedAmountCents) throw new HttpError(409, "Der Tarifpreis hat sich geändert. Bitte bestätige ihn erneut.");
    const [record] = await tx.insert(payments).values({ applicationId: id, businessUserId: user.id,
      planCode: plan.code, amountCents: plan.amountCents, locationLimit: plan.locationLimit, method: data.method, scheduledBilling, renewalConsentAt: data.acceptTestRenewals ? new Date() : null }).returning();
    await tx.insert(events).values({ applicationId: id, actorId: user.id, action: "stripe_test_setup", fromStatus: "submitted", toStatus: "submitted" });
    return record!;
  });
  let customer = payment.providerCustomerId;
  if (!customer) {
    // Stripe keeps idempotency keys at least 24h. Do not retry an uncertain create after that window.
    if (Date.now() - +payment.acceptedAt >= 20 * 3600000) throw new HttpError(409, "Diese Zahlungseinrichtung muss geprüft werden.");
    customer = (await stripeRequest("customers", sandbox, { email: user.email,
      "metadata[beautyhub_payment]": payment.id }, "beautyhub-test-customer-" + payment.id)).id;
    await db.update(payments).set({ providerCustomerId: customer }).where(eq(payments.id, payment.id));
  }
  const callback = new URL("/betriebsantrag/zahlung/" + id, config.origin).href;
  const session = await stripeRequest("checkout/sessions", setupSession, {
    mode: "setup", customer, currency: "eur", "payment_method_types[0]": payment.method, "managed_payments[enabled]": "false",
    "metadata[beautyhub_payment]": payment.id, success_url: callback + "?session_id={CHECKOUT_SESSION_ID}", cancel_url: callback,
  }, "beautyhub-test-setup-" + payment.id + "-" + data.requestId);
  if (!session.url || new URL(session.url).origin !== "https://checkout.stripe.com") throw new HttpError(502, "Stripe-Testlink fehlt.");
  res.json({ url: session.url });
});

async function recordSetup(payment: typeof payments.$inferSelect, session: z.infer<typeof setupSession>) {
  if (payment.status !== "setup" || !payment.businessUserId) return;
  if (session.status !== "complete" || !session.setup_intent || !/^seti_[A-Za-z0-9]+$/.test(session.setup_intent) ||
      session.customer !== payment.providerCustomerId || session.metadata.beautyhub_payment !== payment.id)
    throw new HttpError(409, "Die Test-Zahlungsmethode konnte nicht zugeordnet werden.");
  const intent = await stripeRequest("setup_intents/" + session.setup_intent, setupIntent);
  if (intent.customer !== payment.providerCustomerId || !/^pm_[A-Za-z0-9]+$/.test(intent.payment_method))
    throw new HttpError(409, "Die Test-Zahlungsmethode konnte nicht zugeordnet werden.");
  const method = await stripeRequest("payment_methods/" + intent.payment_method, providerMethod);
  if (method.customer !== payment.providerCustomerId || method.type !== payment.method) throw new HttpError(409, "Die Zahlungsmethode stimmt nicht überein.");
  await db.transaction(async (tx) => {
    const [app] = await tx.select().from(applications).where(eq(applications.id, payment.applicationId)).for("update");
    if (app?.status !== "submitted" || app.businessUserId !== payment.businessUserId) return;
    const [updated] = await tx.update(payments).set({ status: "ready", providerMethodId: method.id })
      .where(and(eq(payments.id, payment.id), eq(payments.status, "setup"))).returning({ id: payments.id });
    if (updated) {
      await tx.update(applications).set({ status: "awaiting_final", updatedAt: new Date() }).where(eq(applications.id, payment.applicationId));
      await tx.insert(events).values({ applicationId: payment.applicationId, actorId: payment.businessUserId,
        action: "stripe_test_ready", fromStatus: "submitted", toStatus: "awaiting_final" });
    }
  });
}

applicationPaymentsRouter.post(path + "/complete", async (req, res) => {
  const id = uuid(req.params.id);
  const userId = req.identity!.id;
  const { sessionId } = input(z.strictObject({ sessionId: z.string().regex(/^cs_test_[A-Za-z0-9]+$/) }), req.body);
  const [payment] = await db.select().from(payments).where(and(eq(payments.applicationId, id), eq(payments.businessUserId, userId)));
  if (!payment?.providerCustomerId) throw new HttpError(404, "Zahlungseinrichtung nicht gefunden.");
  if (payment.status !== "setup") { res.status(204).end(); return; }
  const session = await stripeRequest("checkout/sessions/" + sessionId, setupSession);
  await recordSetup(payment, session);
  res.status(204).end();
});

applicationPaymentsRouter.post(path + "/recover", async (req, res) => {
  res.json(await recoverTestPayment(uuid(req.params.id), req.identity!.id));
});

applicationPaymentsRouter.post("/webhooks/stripe-test-applications", async (req, res) => {
  const config = stripeTestConfig();
  if (!config) throw new HttpError(404, "Stripe-Testmodus ist nicht eingerichtet.");
  if (!Buffer.isBuffer(req.body)) throw new HttpError(400, "Ungültige Stripe-Anfrage.");
  const event = verifyStripeTestEvent(req.body, req.get("stripe-signature") ?? "", config.webhook);
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") {
    const quota = z.object({ id: quotaSessionId, metadata: z.object({ bookity_email_quota: z.uuid() }) }).safeParse(event.data.object);
    if (quota.success && localEmailBillingConfig()) {
      await refreshEmailCheckout(quota.data.id);
      res.status(204).end();
      return;
    }
  }
  if (event.type === "checkout.session.completed") {
    const match = setupSession.safeParse(event.data.object);
    if (match.success) {
      const [payment] = await db.select().from(payments).where(eq(payments.id, match.data.metadata.beautyhub_payment));
      if (payment?.status === "setup" && payment.providerCustomerId) {
        const session = await stripeRequest("checkout/sessions/" + match.data.id, setupSession);
        await recordSetup(payment, session);
      }
    }
  }
  if (["payment_intent.succeeded", "payment_intent.processing", "payment_intent.requires_action",
    "payment_intent.payment_failed", "payment_intent.canceled"].includes(event.type)) {
    const matched = z.object({ id: z.string(), metadata: z.object({ beautyhub_payment: z.uuid() }) }).safeParse(event.data.object);
    if (matched.success) await refreshTestPayment(matched.data.id);
  }
  res.status(204).end();
});

applicationPaymentsRouter.post(path + "/cancel-scheduled", async (req, res) => {
  const id = uuid(req.params.id);
  const userId = req.identity!.id;
  await db.transaction(async (tx) => {
    const [app] = await tx.select().from(applications)
      .where(and(eq(applications.id, id), eq(applications.businessUserId, userId))).for("update");
    if (!app || app.status !== "approved" || !app.organizationId) throw new HttpError(404, "Betriebsabo nicht gefunden.");
    const [payment] = await tx.select().from(payments).where(eq(payments.applicationId, id)).for("update");
    if (!payment?.scheduledBilling || !payment.freePeriodEndsAt) throw new HttpError(409, "Für dieses Abo gilt die Standardkündigung.");
    if (payment.subscriptionCancelledAt) return;
    const now = new Date();
    await lockSaasOrganization(tx, app.organizationId);
    await stopLocalTestRenewals(tx, app.organizationId, now);
    const free = now < payment.freePeriodEndsAt && !payment.firstAttemptAt;
    await tx.update(payments).set({ subscriptionCancelledAt: now, renewalStoppedAt: now,
      ...(free ? { status: "cancelled" as const, nextAttemptAt: null } : {}) }).where(eq(payments.id, payment.id));
    if (free) await tx.update(organizations).set({ firstPaymentPending: false, suspendedAt: now }).where(eq(organizations.id, app.organizationId));
    await tx.update(saasSubscriptions).set({ cancelAtPeriodEnd: true }).where(eq(saasSubscriptions.organizationId, app.organizationId));
    await tx.insert(events).values({ applicationId: id, actorId: userId,
      action: free ? "cancelled_in_free_period" : "cancelled_at_period_end", fromStatus: "approved", toStatus: "approved" });
  });
  res.status(204).end();
});

import { invoiceNumber } from "../services/subscription-invoices";
import { demoDuration } from "../services/demo-access";
import { beginEmailCheckout, emailBillingView, quotaSessionId, refreshEmailCheckout, resumeEmailCheckout } from "../services/email-quota-payments";
import { emailQuotaView } from "../services/email-quota";
import { publishedTariffs, tariffCodes } from "../services/tariff-catalog";
import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, locations, organizations, platformInvoices, saasChanges, saasPlans, saasSubscriptions, subscriptionInvoices } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import { applyDueSaasDowngrade, canAddSaasLocation, clearPendingSaasDowngrade, effectiveSaasState, effectiveSaasSubscription, locationWithinSaasPlan, lockSaasOrganization, saasDay, saasPlanRank } from "../services/saas-subscriptions";

import { beginTestRenewalRecovery, finishTestRenewalRecovery, recoverySessionId } from "../services/business-test-renewal-recovery";
import { localTestRenewalsEnabled, stopLocalTestRenewals } from "../services/business-test-renewal";
import { businessTestRenewals } from "@workspace/db";
import { saasEntitlements, workspaceTariffAccess } from "../services/saas-entitlements";

export const saasRouter: IRouter = Router();
const business = "/organizations/:organizationId/saas";
const admin = "/admin/saas-plans";
const code = z.enum(["starter", "professional", "business_pro", "enterprise"]);
const listPlans = () => db.select().from(saasPlans).orderBy(asc(saasPlans.monthlyCents), asc(saasPlans.code));

saasRouter.get("/business-plans/demo", async (_req, res) => { res.json({ days: await demoDuration() }); });

saasRouter.get("/business-plans", async (_req, res) => {
  const [plans, catalog] = await Promise.all([listPlans(), publishedTariffs()]);
  plans.sort((a, b) => tariffCodes.indexOf(a.code) - tariffCodes.indexOf(b.code));
  res.json(plans.map(({ code, name, monthlyCents, locationLimit, trialDays }) => ({
    code, name, monthlyCents: code === "enterprise" ? null : monthlyCents,
    locationLimit: code === "enterprise" ? null : locationLimit, trialDays,
    ...catalog[code],
  })));
});

saasRouter.get("/organizations/:organizationId/tariff-access", requireAuthentication, requireOrganization, async (req, res) => {
  res.set("Cache-Control", "no-store").json(await workspaceTariffAccess(tenantId(req)));
});
saasRouter.get("/organizations/:organizationId/email-quota", requireAuthentication, requireOrganization,
  allowRoles("owner", "manager"), async (req, res) => {
    res.set("Cache-Control", "no-store").json(await emailQuotaView(tenantId(req)));
  });
const emailBilling = "/organizations/:organizationId/email-billing";
saasRouter.use(emailBilling, requireAuthentication, requireOrganization, allowRoles("owner"));
saasRouter.get(emailBilling, async (req, res) => {
  res.set("Cache-Control", "no-store").json(await emailBillingView(tenantId(req)));
});
const emailBillingLimit = rateLimit({ windowMs: 3600000, limit: 30, keyGenerator: (req) => req.identity!.id });
const paymentFields = { expectedCents: z.number().int().min(50).max(99999999), requestId: z.uuid() };
saasRouter.post(emailBilling + "/checkout", emailBillingLimit, async (req, res) => {
  const data = input(z.discriminatedUnion("kind", [
    z.strictObject({ ...paymentFields, kind: z.literal("addon"), units: z.number().int().positive() }),
    z.strictObject({ ...paymentFields, kind: z.literal("overage") }),
  ]), req.body);
  res.set("Cache-Control", "no-store").json(await beginEmailCheckout(tenantId(req), req.identity!.id, data));
});
saasRouter.post(emailBilling + "/checkout/:id", emailBillingLimit, async (req, res) => {
  res.set("Cache-Control", "no-store").json(await resumeEmailCheckout(tenantId(req), uuid(req.params.id)));
});
saasRouter.post(emailBilling + "/complete", emailBillingLimit, async (req, res) => {
  const { sessionId } = input(z.strictObject({ sessionId: quotaSessionId }), req.body);
  res.set("Cache-Control", "no-store").json({ status: await refreshEmailCheckout(sessionId, tenantId(req)) });
});
saasRouter.use(business, requireAuthentication, requireOrganization, allowRoles("owner"));
saasRouter.get(business + "/invoices", async (req, res) => {
  const { offset } = input(z.strictObject({ offset: z.coerce.number().int().min(0).max(10000).default(0) }), req.query);
  const organizationId = tenantId(req);
  const { rows } = await db.execute<{
    id: string; sequence: number | null; documentNumber: string | null; issuedAt: Date;
    amountCents: number | null; periodStartsAt: Date | null; periodEndsAt: Date | null;
    format: "test-pdf" | "zugferd-test" | "external-pdf"; canDownload: boolean; dueOn: string | null; paidAt: Date | null;
  }>(sql`
    select id, sequence, document_number as "documentNumber", issued_at as "issuedAt", amount_cents as "amountCents",
      period_starts_at as "periodStartsAt", period_ends_at as "periodEndsAt", format,
      content is not null as "canDownload", null::text as "dueOn", null::timestamptz as "paidAt"
    from subscription_invoices where organization_id = ${organizationId}
    union all
    select id, null, reference, recorded_at, null, null, null, 'external-pdf', true, due_on::text, paid_at
    from platform_invoices where organization_id = ${organizationId} and pdf is not null
    order by "issuedAt" desc, id desc, format
    limit 21 offset ${offset}`);
  res.set("Cache-Control", "private, no-store").json({
    invoices: rows.slice(0, 20).map(({ sequence, documentNumber, ...invoice }) => ({
      ...invoice, number: sequence === null ? documentNumber : invoiceNumber(sequence, documentNumber),
    })),
    hasMore: rows.length > 20,
  });
});

saasRouter.get(business + "/external-invoices/:invoiceId", async (req, res) => {
  const id = uuid(req.params.invoiceId);
  const [invoice] = await db.select({ pdf: platformInvoices.pdf }).from(platformInvoices)
    .where(and(eq(platformInvoices.id, id), eq(platformInvoices.organizationId, tenantId(req))));
  if (!invoice?.pdf) throw new HttpError(404, "Rechnung nicht gefunden.");
  res.set("Cache-Control", "private, no-store").attachment("Bookity-Rechnung-" + id + ".pdf")
    .type("application/pdf").send(invoice.pdf);
});

saasRouter.get(business + "/invoices/:invoiceId", async (req, res) => {
  const [invoice] = await db.select({ sequence: subscriptionInvoices.sequence, documentNumber: subscriptionInvoices.documentNumber, content: subscriptionInvoices.content })
    .from(subscriptionInvoices).where(and(eq(subscriptionInvoices.id, uuid(req.params.invoiceId)),
      eq(subscriptionInvoices.organizationId, tenantId(req))));
  if (!invoice?.content) throw new HttpError(404, "Abo-Rechnung nicht gefunden.");
  res.set("Cache-Control", "private, no-store").attachment("Bookity-" + invoiceNumber(invoice.sequence, invoice.documentNumber) + ".pdf")
    .type("application/pdf").send(invoice.content);
});

saasRouter.get(business, async (req, res) => {
  const organizationId = tenantId(req);
  const view = await db.transaction(async (tx) => {
    const [entry] = await tx.select({
      current: saasSubscriptions, demoAccessEndsAt: organizations.demoAccessEndsAt, demoPlanCode: organizations.demoPlanCode, demoOnly: organizations.demoApplicationOnly, demoRequestedPlanCode: organizations.demoRequestedPlanCode, firstPaymentPending: organizations.firstPaymentPending, contractLocationLimit: organizations.contractLocationLimit, keepsLegacyFeatures: organizations.keepsLegacyFeatures,
    }).from(organizations).leftJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
      .where(eq(organizations.id, organizationId));
    const current = entry?.current ? effectiveSaasSubscription(entry.current) : null;
    const demoAccessEndsAt = !entry?.firstPaymentPending && entry?.demoAccessEndsAt && entry.demoAccessEndsAt > new Date() ? entry.demoAccessEndsAt : null;
    const catalog = await publishedTariffs(tx);
    const entitlements = saasEntitlements(entry?.keepsLegacyFeatures ?? false, current, demoAccessEndsAt, catalog, entry?.firstPaymentPending, entry?.demoPlanCode);
    const activeLocations = await tx.select({ id: locations.id, name: locations.name, city: locations.city, newBookingsBlockedAt: locations.newBookingsBlockedAt }).from(locations)
      .where(and(eq(locations.organizationId, organizationId), locationWithinSaasPlan())).orderBy(asc(locations.name), asc(locations.id));
    const history = await tx.select().from(saasChanges).where(eq(saasChanges.organizationId, organizationId))
      .orderBy(desc(saasChanges.createdAt), desc(saasChanges.requestId)).limit(4);
    const plans = await tx.select().from(saasPlans).orderBy(asc(saasPlans.monthlyCents), asc(saasPlans.code));
    const [renewal] = current ? await tx.select({ id: businessTestRenewals.id, status: businessTestRenewals.status, amountCents: businessTestRenewals.amountCents,
      dueAt: businessTestRenewals.dueAt }).from(businessTestRenewals).where(eq(businessTestRenewals.organizationId, organizationId))
      .orderBy(desc(businessTestRenewals.dueAt)).limit(1) : [];
    const subscription = current ? { ...current, state: effectiveSaasState(current) } : null;
    const locationCount = activeLocations.length;
    const locationLimit = demoAccessEndsAt && entry?.demoPlanCode ? plans.find((plan) => plan.code === entry.demoPlanCode)?.locationLimit ?? null : (current?.planCode === entry?.current?.planCode ? entry?.contractLocationLimit : null) ?? plans.find((plan) => plan.code === subscription?.planCode)?.locationLimit ?? null;
    const canAddLocation = entry?.firstPaymentPending ? false : demoAccessEndsAt && entry?.demoPlanCode ? locationCount < (locationLimit ?? 0) : entry?.demoOnly ? false : subscription && locationLimit !== null
      ? canAddSaasLocation(subscription.state, locationCount, locationLimit) && (!current?.pendingPlanCode ||
          activeLocations.filter(({ newBookingsBlockedAt }) => !newBookingsBlockedAt).length < (plans.find(({ code }) => code === current.pendingPlanCode)?.locationLimit ?? 0))
      : true;
    return { renewalRecoveryEnabled: localTestRenewalsEnabled(), current: subscription, activeLocations, demoAccessEndsAt: entry?.demoAccessEndsAt, demoPlanCode: entry?.demoPlanCode, demoOnly: entry?.demoOnly, demoRequestedPlanCode: entry?.demoRequestedPlanCode, firstPaymentPending: entry?.firstPaymentPending ?? false, locationCount, locationLimit, canAddLocation, entitlements, history, plans: plans.map((plan) => ({ ...plan, ...catalog[plan.code] })), renewal };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json({ ...view, currency: "EUR" });
});

const recoveryLimit = rateLimit({ windowMs: 3600000, limit: 20, keyGenerator: (req) => req.identity!.id });
saasRouter.post(business + "/renewal/setup", recoveryLimit, async (req, res) => {
  const data = input(z.strictObject({ requestId: z.uuid(), renewalId: z.uuid(), expectedAmountCents: z.number().int().positive(),
    method: z.enum(["card", "sepa_debit"]), authorizeRetryAndRenewals: z.literal(true) }), req.body);
  res.setHeader("Cache-Control", "no-store");
  res.json(await beginTestRenewalRecovery(tenantId(req), data.renewalId, req.identity!.id, data));
});

saasRouter.post(business + "/renewal/complete", recoveryLimit, async (req, res) => {
  const { sessionId } = input(z.strictObject({ sessionId: recoverySessionId }), req.body);
  await finishTestRenewalRecovery(tenantId(req), req.identity!.id, sessionId);
  res.status(204).end();
});

saasRouter.post(business + "/changes", async (req, res) => {
  const organizationId = tenantId(req);
  const change = input(z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("activate"), planCode: code, expectedCents: z.number().int().min(0), requestId: z.uuid(), excludedLocationIds: z.array(z.uuid()).max(1000).optional() }),
    z.strictObject({ action: z.literal("cancel"), requestId: z.uuid(), feedback: z.string().trim().max(500).optional() }),
  ]), req.body);
  await db.transaction(async (tx) => {
    await lockSaasOrganization(tx, organizationId);
    const [organization] = await tx.select({ pending: organizations.firstPaymentPending, demoOnly: organizations.demoApplicationOnly }).from(organizations).where(eq(organizations.id, organizationId));
    if (organization?.demoOnly) throw new HttpError(409, "Bitte wähle nach Ablauf der Demo einen Tarif zur Kontaktaufnahme.", "DEMO_PLAN_REQUIRED");
    if (organization?.pending) throw new HttpError(409, "Tarifänderung nach bestätigter Erstzahlung möglich.", "FIRST_PAYMENT_PENDING");
    const excludedIds = change.action === "activate" ? [...(change.excludedLocationIds ?? [])].sort() : [];
    if (new Set(excludedIds).size !== excludedIds.length) throw new HttpError(400, "Standorte können nur einmal ausgewählt werden.");
    const [prior] = await tx.select().from(saasChanges).where(and(eq(saasChanges.organizationId, organizationId),
      eq(saasChanges.requestId, change.requestId)));
    if (prior) {
      if (prior.action === change.action && ((change.action === "cancel" && prior.feedback === (change.feedback || null)) ||
          (change.action === "activate" && prior.planCode === change.planCode && prior.amountCents === change.expectedCents && excludedIds.join() === (prior.excludedLocationIds ?? []).join()))) return;
      throw new HttpError(409, "Dieser Schlüssel wurde bereits für eine andere Tarifänderung verwendet.");
    }
    const now = new Date();
    await stopLocalTestRenewals(tx, organizationId, now);
    const current = await applyDueSaasDowngrade(tx, organizationId, now);
    if (change.action === "activate" && current && ["active", "trial"].includes(effectiveSaasState(current, now))
        && saasPlanRank.indexOf(change.planCode) < saasPlanRank.findIndex((planCode) => planCode === current.planCode)) {
      const [target] = await tx.select().from(saasPlans).where(eq(saasPlans.code, change.planCode)).for("share");
      if (!target || target.monthlyCents !== change.expectedCents) throw new HttpError(409, "Der Tarifpreis wurde geändert.");
      const active = await tx.select({ id: locations.id }).from(locations)
        .where(and(eq(locations.organizationId, organizationId), locationWithinSaasPlan(now)));
      const activeIds = new Set(active.map(({ id }) => id));
      if (excludedIds.length !== Math.max(0, active.length - target.locationLimit) || excludedIds.some((id) => !activeIds.has(id))) {
        throw new HttpError(409, "Die Standortauswahl passt nicht zum neuen Tarif. Bitte prüfe die Auswahl.", "SAAS_LOCATION_SELECTION_REQUIRED");
      }
      await clearPendingSaasDowngrade(tx, current);
      if (excludedIds.length) await tx.update(locations).set({ newBookingsBlockedAt: current.periodEndsAt })
        .where(and(eq(locations.organizationId, organizationId), inArray(locations.id, excludedIds)));
      await tx.update(saasSubscriptions).set({ pendingPlanCode: target.code, cancelAtPeriodEnd: false })
        .where(eq(saasSubscriptions.organizationId, organizationId));
      await tx.insert(saasChanges).values({ organizationId, requestId: change.requestId, action: "activate", planCode: target.code,
        amountCents: target.monthlyCents, effectiveAt: current.periodEndsAt, excludedLocationIds: excludedIds,
        periodEndsAt: new Date(+current.periodEndsAt + 30 * saasDay) });
      return;
    }
    if (excludedIds.length) throw new HttpError(409, "Die Standortauswahl gilt nur für einen vorgemerkten Downgrade.");
    const next = change.action === "cancel" ? await cancel() : await activate();
    await clearPendingSaasDowngrade(tx, current);
    await tx.insert(saasSubscriptions).values({ organizationId, planCode: next.planCode, state: next.state, periodEndsAt: next.periodEndsAt, cancelAtPeriodEnd: next.cancelAtPeriodEnd })
      .onConflictDoUpdate({ target: saasSubscriptions.organizationId,
        set: { planCode: next.planCode, state: next.state, periodEndsAt: next.periodEndsAt, cancelAtPeriodEnd: next.cancelAtPeriodEnd, pendingPlanCode: null } });
    await tx.insert(saasChanges).values({ organizationId, planCode: next.planCode, amountCents: next.amountCents,
      periodEndsAt: next.periodEndsAt, requestId: change.requestId, action: change.action, feedback: change.action === "cancel" ? change.feedback || null : null });

    async function cancel() {
      if (!current || current.cancelAtPeriodEnd || current.state === "cancelled") throw new HttpError(409, "Kein kündbarer Tarif vorhanden.");
      const scheduled = current.periodEndsAt > now;
      return { planCode: current.planCode, state: scheduled ? current.state : "cancelled" as const,
        amountCents: 0, periodEndsAt: current.periodEndsAt, cancelAtPeriodEnd: scheduled };
    }

    async function activate() {
      if (change.action !== "activate") throw new Error("Invalid activation");
      const [plan] = await tx.select().from(saasPlans).where(eq(saasPlans.code, change.planCode)).for("share");
      if (!plan || plan.monthlyCents !== change.expectedCents) throw new HttpError(409, "Der Tarifpreis wurde geändert.");
      if (current && current.planCode === plan.code && effectiveSaasState(current, now) === "active") {
        throw new HttpError(409, "Dieser Tarif ist bereits aktiv.");
      }
      return { planCode: plan.code, state: "active" as const, amountCents: plan.monthlyCents, cancelAtPeriodEnd: false,
        periodEndsAt: new Date(+now + 30 * saasDay) };
    }
  });
  res.status(204).end();
});

// The foundation router protects /admin before dispatching here.
saasRouter.get(admin, async (_req, res) => { res.json(await listPlans()); });
saasRouter.put(admin + "/:code", async (req, res) => {
  const planCode = input(code, req.params.code);
  const data = input(z.strictObject({
    name: z.string().trim().min(1).max(80), monthlyCents: z.number().int().min(0).max(10000000),
    locationLimit: z.number().int().min(1).max(1000), trialDays: z.number().int().min(0).max(90),
  }), req.body);
  if (planCode !== "professional" && data.trialDays) throw new HttpError(400, "Die Testphase gilt für Professional.");
  const [plan] = await db.update(saasPlans).set(data).where(eq(saasPlans.code, planCode)).returning();
  if (!plan) throw new HttpError(404, "Tarif nicht gefunden.");
  res.json(plan);
});

saasRouter.put(business + "/demo-plan", async (req, res) => {
  const organizationId = tenantId(req);
  const { planCode } = input(z.strictObject({ planCode: code }), req.body);
  await db.transaction(async (tx) => {
    const [organization] = await tx.select().from(organizations).where(eq(organizations.id, organizationId)).for("update");
    if (!organization?.demoApplicationOnly || !organization.demoAccessEndsAt || +organization.demoAccessEndsAt > Date.now()) {
      throw new HttpError(409, "Die Tarifauswahl öffnet nach Ablauf der Demo.");
    }
    await tx.update(organizations).set({ demoRequestedPlanCode: planCode }).where(eq(organizations.id, organizationId));
  });
  res.status(204).end();
});

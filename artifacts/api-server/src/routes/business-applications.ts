import { freeBillingPeriod } from "../services/billing-schedule";
import { demoDuration } from "../services/demo-access";
import { tariffCodes } from "../services/tariff-catalog";
import { platformBusinessAudit } from "@workspace/db";
import { applicationMailActions, applicationTemplateVersion, renderApplicationMail } from "../services/application-mail";
import { assertCompanyTrialAvailable } from "../services/company-trials";
import { clerkBusinessInvitation, onboardingOrigin } from "../services/business-enrollment";
import { stripeTestConfig } from "../services/stripe-test";
import { createHash, randomBytes } from "node:crypto";
import { clerkClient } from "@clerk/express";
import { and, desc, eq, gt, ilike, inArray, or, sql } from "drizzle-orm";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod/v4";
import { applicationStatuses, businessApplications as applications, businessApplicationEvents as events, businessApplicationPayments as payments, categories, db, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { loadIdentity, requireAuthentication } from "../middlewares/authentication";
import { activateBusinessIdentity } from "../services/business-identity";
import { configuredBookingEmailProvider } from "../services/booking-email-delivery";
import { requirePlatformIntake } from "../services/platform-settings";
import type { BookingTransaction } from "../services/booking-quote";
import { provisionBusiness } from "./organizations";

const path = "/business-applications";
const admin = "/admin" + path;
const ops = "/ops" + path;
const field = (max = 120) => z.string().trim().min(1).max(max);
const optional = (max = 120) => z.string().trim().max(max).optional();
const postal = z.string().regex(/^\d{5}$/);
const tokenInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const firstForm = z.strictObject({
  requestId: z.uuid(), language: z.enum(["de", "en"]).optional(), businessName: field(), city: field(), ownerName: field(), postalCode: postal, country: z.literal("DE"),
  categoryIds: z.array(z.uuid()).min(1).max(10), teamSize: z.enum(["1", "2-4", "5-7", "8+"]),
  phone: optional(40).refine((value) => !value || /^[+0-9 ()/.-]{6,40}$/.test(value)),
  plan: z.enum(["starter", "professional", "business_pro", "enterprise", "demo"]).optional(), source: optional(), businessEmail: z.email().max(254).transform((email) => email.toLowerCase()).optional(),
});
const agreementVersion = "business-preview-2026-12-17";
const fullForm = z.strictObject({
  legalName: field(), legalForm: field(), representative: field(), street: field(), houseNumber: field(20),
  postalCode: postal, city: field(), billingAddress: optional(300), register: optional(200), civilNames: optional(4800),
  vatId: optional(30), businessTaxId: optional(30), tradingName: optional(), taxNumber: optional(32), phone: optional(40),
});
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
type Application = typeof applications.$inferSelect;
type Status = Application["status"];
const summary = { id: applications.id, businessName: applications.businessName, ownerName: applications.ownerName,
  city: applications.city, teamSize: applications.teamSize, status: applications.status, updatedAt: applications.updatedAt };
const visible = { ...summary, organizationId: applications.organizationId };
const notFound = () => new HttpError(404, "Betriebsantrag nicht gefunden.");

async function append(tx: BookingTransaction, id: string, actorId: string | null, action: string,
  fromStatus: Status | null, toStatus: Status, note?: string) {
  const [event] = await tx.insert(events).values({ applicationId: id, actorId, action, fromStatus, toStatus, note })
    .returning({ id: events.id });
  return event!.id;
}

export const businessApplicationsRouter = Router();
// Admin paths inherit foundation's server-side platform administrator check.
businessApplicationsRouter.post(path + "/register", rateLimit({ windowMs: 3600000, limit: 8 }), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { token } = input(z.strictObject({ token: tokenInput }), req.body);
  const hash = digest(token);
  const [row] = await db.select().from(applications).where(and(eq(applications.invitationHash, hash),
    eq(applications.status, "invited"), gt(applications.invitationExpiresAt, new Date())));
  if (!row) throw notFound();
  res.json(await clerkBusinessInvitation(row.initial.businessEmail ?? row.contactEmail, { kind: "application", hash }));
});
businessApplicationsRouter.use(path, requireAuthentication);
businessApplicationsRouter.post(path, rateLimit({ windowMs: 3600000, limit: 12, keyGenerator: (req) => req.identity!.id }), async (req, res) => {
  const identity = (await loadIdentity(req, { refreshProfile: true }))!;
  if (!identity.emailVerified || !identity.email || identity.deletionRequestedAt) throw new HttpError(403, "Eine verifizierte E-Mail-Adresse ist erforderlich.");
  const { requestId, businessName, city, ownerName, teamSize, ...initial } = input(firstForm, req.body);
  const language = initial.language ?? identity.emailLanguage;
  const result = await db.transaction(async (tx) => {
    const replay = async () => {
      const [existing] = await tx.select({ ...visible, applicantId: applications.applicantId })
        .from(applications).where(eq(applications.id, requestId));
      if (!existing) return undefined;
      if (existing.applicantId !== identity.id) throw new HttpError(409, "Die Vorgangsnummer ist bereits vergeben.");
      const { applicantId: _applicantId, ...row } = existing;
      return { created: false, row };
    };
    const previous = await replay();
    if (previous) return previous;
    await requirePlatformIntake(tx, "businessRegistrationOpen");
    const selected = await tx.select({ id: categories.id }).from(categories).where(inArray(categories.id, initial.categoryIds));
    if (selected.length !== initial.categoryIds.length) throw new HttpError(400, "Ungültige Kategorieauswahl.");
    const [row] = await tx.insert(applications).values({ id: requestId, applicantId: identity.id, contactEmail: identity.email,
      businessName, city, ownerName, teamSize, initial }).onConflictDoNothing({ target: applications.id }).returning(visible);
    if (!row) return (await replay())!;
    const eventId = await append(tx, row.id, identity.id, "received", null, "received");
    return { created: true, row: { ...row, eventId } };
  });
  if (result.created && "eventId" in result.row && result.row.eventId) {
    let delivery: "sent" | "captured" | "manual" | "failed" = "manual";
    try {
      const provider = configuredBookingEmailProvider();
      if (provider) {
        await provider(result.row.eventId, { to: identity.email, calendar: "",
          ...renderApplicationMail("received", language, businessName, { reference: requestId }) });
        delivery = process.env.BEAUTYHUB_BOOKING_EMAIL_MODE === "capture" ? "captured" : "sent";
      }
    } catch { delivery = "failed"; }
    await db.update(events).set({ mailTemplate: "received:" + language + ":v" + applicationTemplateVersion,
      mailDelivery: delivery }).where(eq(events.id, result.row.eventId));
  }
  res.status(result.created ? 201 : 200).json(result.row);
});

businessApplicationsRouter.get(path, async (req, res) => {
  const id = req.identity!.id;
  res.json(await db.select({ ...visible,
    canSetUpPayment: sql<boolean>`(${applications.businessUserId} = ${id} and coalesce(${applications.initial}->>'plan','') <> 'demo' and ${applications.status} in ('submitted', 'awaiting_final', 'approved'))`,
    canWithdraw: sql<boolean>`(${applications.applicantId} = ${id} and ${applications.status} not in ('approved', 'rejected', 'withdrawn'))`,
    feedback: sql<string | null>`case when ${applications.status} in ('changes_requested', 'rejected') then (
      select decision.note from business_application_events decision
      where decision.application_id = business_applications.id and decision.to_status = business_applications.status
      order by decision.created_at desc, decision.id desc limit 1) end`,
    organizationId: sql<string | null>`case when ${applications.businessUserId} = ${id} then ${applications.organizationId} else null end` }).from(applications).where(or(eq(applications.applicantId, id), eq(applications.businessUserId, id)))
    .orderBy(desc(applications.updatedAt)).limit(50));
});

businessApplicationsRouter.post(path + "/:id/withdraw", async (req, res) => {
  const id = uuid(req.params.id);
  const identity = req.identity!;
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(applications).where(eq(applications.id, id)).for("update");
    if (!row || row.applicantId !== identity.id) throw notFound();
    if (row.status === "withdrawn") return;
    if (row.status === "approved" || row.status === "rejected") throw new HttpError(409, "Dieser Antrag wurde bereits entschieden.");
    await tx.update(applications).set({ status: "withdrawn", invitationHash: null, invitationExpiresAt: null, updatedAt: new Date() })
      .where(eq(applications.id, id));
    await append(tx, id, identity.id, "withdrawn", row.status, "withdrawn");
  });
  res.status(204).end();
});

businessApplicationsRouter.post(path + "/open", async (req, res) => {
  const { token } = input(z.strictObject({ token: tokenInput }), req.body);
  const identity = (await loadIdentity(req, { refreshProfile: true }))!;
  const [row] = await db.select().from(applications).where(eq(applications.invitationHash, digest(token)));
  if (!row || row.status !== "invited" || !row.invitationExpiresAt || +row.invitationExpiresAt <= Date.now()) throw notFound();
  if (identity.accountDomain !== "business" || !identity.emailVerified || identity.email !== (row.initial.businessEmail ?? row.contactEmail) || identity.deletionRequestedAt) throw new HttpError(403, "Bitte melde dich mit der eingeladenen, verifizierten E-Mail-Adresse an.");
  res.json({ id: row.id, businessName: row.businessName, ownerName: row.ownerName, city: row.city, postalCode: row.initial.postalCode, street: row.initial.street, houseNumber: row.initial.houseNumber, phone: row.initial.phone, isDemo: row.initial.plan === "demo", details: row.details });
});

businessApplicationsRouter.post(path + "/submit", async (req, res) => {
  const { token, details } = input(z.strictObject({ token: tokenInput, details: fullForm, confirmBusinessAccount: z.literal(true), agreementVersion: z.literal(agreementVersion) }), req.body);
  const identity = (await loadIdentity(req, { refreshProfile: true }))!;
  const result = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(applications).where(eq(applications.invitationHash, digest(token))).for("update");
    if (!row || row.status !== "invited" || !row.invitationExpiresAt || +row.invitationExpiresAt <= Date.now()) throw notFound();
    if (identity.accountDomain !== "business" || !identity.emailVerified || identity.email !== (row.initial.businessEmail ?? row.contactEmail) || identity.deletionRequestedAt) throw new HttpError(403, "Bitte melde dich mit der eingeladenen, verifizierten E-Mail-Adresse an.");
    const [payment] = await tx.select({ status: payments.status, businessUserId: payments.businessUserId }).from(payments)
      .where(eq(payments.applicationId, row.id));
    const status = payment?.status === "ready" && payment.businessUserId === identity.id ? "awaiting_final" : "submitted";
    const [updated] = await tx.update(applications).set({ details, businessUserId: identity.id, status, agreementVersion, agreementAcceptedAt: new Date(),
      invitationHash: null, invitationExpiresAt: null, updatedAt: new Date() }).where(eq(applications.id, row.id)).returning(visible);
    const eventId = await append(tx, row.id, identity.id, "submitted", "invited", status);
    return { ...updated!, eventId, isDemo: row.initial.plan === "demo" };
  });
  res.json(result);
});

businessApplicationsRouter.get([admin, ops], async (req, res) => {
  const { status, search, offset } = input(z.strictObject({ status: z.enum(applicationStatuses).optional(),
    search: z.string().trim().max(120).optional(), offset: z.coerce.number().int().min(0).max(10000).default(0) }), req.query);
  const rows = await db.select(summary).from(applications).where(and(status ? eq(applications.status, status) : undefined,
    search ? or(ilike(applications.businessName, "%" + search + "%"), ilike(applications.city, "%" + search + "%"),
      z.uuid().safeParse(search).success ? eq(applications.id, search) : undefined) : undefined))
    .orderBy(desc(applications.createdAt), desc(applications.id)).offset(offset).limit(26);
  res.json({ rows: rows.slice(0, 25), hasMore: rows.length > 25 });
});

businessApplicationsRouter.get([admin + "/:id", ops + "/:id"], async (req, res) => {
  const id = uuid(req.params.id);
  const [entry] = await db.select({ row: applications, reviewer: users.displayName }).from(applications)
    .leftJoin(users, eq(users.id, applications.assignedTo)).where(eq(applications.id, id));
  if (!entry) throw notFound();
  const { row, reviewer } = entry;
  const timeline = await db.select().from(events).where(eq(events.applicationId, id)).orderBy(desc(events.createdAt), desc(events.id)).limit(100);
  const { invitationHash: _invitationHash, trackingHash: _trackingHash, ...application } = row;
  const [payment] = await db.select({ status: payments.status, amountCents: payments.amountCents, planCode: payments.planCode, method: payments.method, id: payments.id, providerIntentId: payments.providerIntentId, scheduledBilling: payments.scheduledBilling }).from(payments).where(eq(payments.applicationId, id));
  res.json({ application, timeline, reviewer, payment, billingTestEnabled: !!stripeTestConfig(), scheduledBilling: payment?.scheduledBilling });
});

businessApplicationsRouter.post(ops + "/:id/mail-preview", async (req, res) => {
  const id = uuid(req.params.id);
  const { action, language, note } = input(z.strictObject({
    action: z.enum(applicationMailActions), language: z.enum(["de", "en"]), note: optional(1000),
  }), req.body);
  const [row] = await db.select({ businessName: applications.businessName, contactEmail: applications.contactEmail, initial: applications.initial })
    .from(applications).where(eq(applications.id, id));
  if (!row) throw notFound();
  const link = action === "invite" ? (language === "de" ? "[Einladungslink]" : "[Invitation link]") : action === "approve" ? (language === "de" ? "[Link zum Betriebsdashboard]" : "[Business dashboard link]") : undefined;
  const paymentPending = action === "approve" && !!await db.query.businessApplicationPayments.findFirst({ where: eq(payments.applicationId, id), columns: { id: true } });
  res.json({ to: row.initial.businessEmail ?? row.contactEmail, version: applicationTemplateVersion,
    ...renderApplicationMail(action, language, row.businessName, { note, link, paymentPending }) });
});

businessApplicationsRouter.post([admin + "/:id/actions", ops + "/:id/actions"], async (req, res) => {
  const id = uuid(req.params.id);
  const staffId: string | undefined = res.locals.platformStaff?.id;
  const actorId = req.identity?.id ?? null;
  const { action, note, offer, language, requestId, demoPlanCode } = input(z.strictObject({
    action: z.enum(["invite", "revoke", "request_changes", "reject", "approve", "claim", "enterprise_offer"]),
    demoPlanCode: z.enum(tariffCodes).optional(), requestId: z.uuid().optional(), language: z.enum(["de", "en"]).optional(),
    note: optional(1000), offer: z.strictObject({ amountCents: z.number().int().min(1).max(10000000), locationLimit: z.number().int().min(1).max(1000) }).optional(),
  }), req.body);
  const mailAction = applicationMailActions.find((item) => item === action);
  if (staffId && (!mailAction || !requestId))
    throw new HttpError(400, "Für diese Aktion sind eine E-Mail-Vorlage und eine Vorgangs-ID erforderlich.");
  const mode = process.env.BEAUTYHUB_BOOKING_EMAIL_MODE;
  const provider = staffId && ["capture", "resend", "resend-test", "http"].includes(mode ?? "") ? configuredBookingEmailProvider() : undefined;
  res.setHeader("Cache-Control", "no-store");
  let verified: { userId: string; email: string } | undefined;
  if (action === "approve") {
    const [candidate] = await db.select({ id: users.id, provider: users.externalIdentityId }).from(applications)
      .innerJoin(users, eq(users.id, applications.businessUserId)).where(and(eq(applications.id, id), inArray(applications.status, ["submitted", "awaiting_final"])));
    if (candidate) {
      const account = await clerkClient.users.getUser(candidate.provider);
      const primary = account.emailAddresses.find((address) => address.id === account.primaryEmailAddressId);
      if (primary?.verification?.status === "verified") verified = { userId: candidate.id, email: primary.emailAddress.trim().toLowerCase() };
    }
  }
  const result = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(applications).where(eq(applications.id, id)).for("update");
    if (!row) throw notFound();
    const mailLanguage = language ?? row.initial.language ?? "de";
    const templatePrefix = mailAction + ":" + mailLanguage + ":v";
    const template = templatePrefix + applicationTemplateVersion;
    if (staffId && requestId) {
      const [prior] = await tx.select().from(events).where(eq(events.id, requestId));
      if (prior) {
        if (prior.applicationId !== id || prior.platformStaffId !== staffId || !prior.mailTemplate?.startsWith(templatePrefix) || prior.note !== (note ?? null))
          throw new HttpError(409, "Diese Vorgangs-ID wurde bereits verwendet.");
        return { status: prior.toStatus, organizationId: row.organizationId, delivery: prior.mailDelivery, eventId: prior.id };
      }
    }
    if (action === "approve" && row.status === "approved") return { status: row.status, organizationId: row.organizationId };
    if (action === "claim" && !["received", "approved", "rejected", "withdrawn"].includes(row.status)) {
      if (row.assignedTo === actorId) return { status: row.status, organizationId: row.organizationId };
      await tx.update(applications).set({ assignedTo: actorId }).where(eq(applications.id, id));
      const eventId = await append(tx, id, actorId, action, row.status, row.status);
      return { status: row.status, organizationId: row.organizationId, eventId };
    }
    if (action === "enterprise_offer") {
      if (!offer || !["initial_review", "invited", "submitted", "awaiting_final", "changes_requested"].includes(row.status))
        throw new HttpError(409, "Ein individuelles Angebot ist in diesem Status nicht verfügbar.");
      const [existing] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.applicationId, id));
      if (existing) throw new HttpError(409, "Zu diesem Antrag liegt bereits eine Zahlungsautorisierung vor.");
      await tx.update(applications).set({ enterpriseOffer: offer, updatedAt: new Date() }).where(eq(applications.id, id));
      const eventId = await append(tx, id, actorId, action, row.status, row.status, JSON.stringify(offer));
      return { status: row.status, organizationId: row.organizationId, eventId };
    }
    let token: string | undefined;
    let paymentPending = false;
    let organizationId = row.organizationId;
    const contactEmail = row.initial.businessEmail ?? row.contactEmail;
    let status: Status;
    if (action === "claim" && row.status === "received") {
      status = "initial_review";
    } else if (action === "invite" && ["received", "initial_review", "invited", "changes_requested"].includes(row.status)) {
      status = "invited";
      token = randomBytes(32).toString("base64url");
    } else if (action === "revoke" && row.status === "invited") {
      status = "changes_requested";
    } else if (action === "request_changes" && ["received", "initial_review", "submitted", "awaiting_final"].includes(row.status) && note) {
      status = "changes_requested";
    } else if (action === "reject" && !["approved", "rejected", "withdrawn"].includes(row.status) && note) {
      status = "rejected";
    } else if (action === "approve" && ["submitted", "awaiting_final"].includes(row.status) && row.details && row.businessUserId) {
      if (!verified || verified.userId !== row.businessUserId || verified.email !== (row.initial.businessEmail ?? row.contactEmail)) {
        throw new HttpError(409, "Das eingeladene Geschäftskonto konnte nicht erneut verifiziert werden.");
      }
      const account = await activateBusinessIdentity(tx, row.businessUserId);
      const [payment] = await tx.select().from(payments).where(eq(payments.applicationId, id)).for("update");
      if (row.initial.plan === "demo") {
        if (!staffId || !requestId || !demoPlanCode || payment) throw new HttpError(409, "Wähle im Management Center das Demo-Paket.");
        await assertCompanyTrialAvailable(tx, id, true);
        const endsAt = new Date(Date.now() + await demoDuration(tx) * 86400000);
        organizationId = await provisionBusiness(tx, { name: row.businessName, categoryId: row.initial.categoryIds[0]!,
          categoryIds: row.initial.categoryIds, address: row.details, demo: { code: demoPlanCode, endsAt } }, account, actorId);
        await tx.insert(platformBusinessAudit).values({ id: requestId, organizationId, staffId, action: "demo_granted", demoEndsAt: endsAt, demoPlanCode });
      } else if (payment || row.agreementVersion) {
        if (!stripeTestConfig() || payment?.status !== "ready" || !payment.providerMethodId ||
            payment.businessUserId !== account.id || row.organizationId) throw new HttpError(409, "Vor Freigabe muss das Geschäftskonto die Test-Zahlungsmethode und den Tarif bestätigen.");
        organizationId = await provisionBusiness(tx, { name: row.businessName, categoryId: row.initial.categoryIds[0]!,
          categoryIds: row.initial.categoryIds, address: row.details, pendingPayment: true, locationLimit: payment.locationLimit ?? undefined }, account, actorId);
        paymentPending = true;
        const freePeriodEndsAt = payment.scheduledBilling ? new Date(Date.now() + freeBillingPeriod) : null;
        await tx.update(payments).set({ status: "queued", approvedBy: actorId, approvedByStaff: staffId,
          freePeriodEndsAt, firstDueAt: freePeriodEndsAt,
          nextAttemptAt: payment.method === "card" ? freePeriodEndsAt : null }).where(eq(payments.id, payment.id));
      } else {
        await assertCompanyTrialAvailable(tx, id);
        const [categoryId] = row.initial.categoryIds;
        organizationId = await provisionBusiness(tx, { name: row.businessName, categoryId: categoryId!,
          categoryIds: row.initial.categoryIds, address: row.details }, account, actorId);
      }
      status = "approved";
    } else {
      throw new HttpError(409, "Diese Aktion ist für den aktuellen Status nicht verfügbar. Bei Rückfragen und Ablehnungen ist eine Begründung erforderlich.");
    }
    await tx.update(applications).set({ status, organizationId, activationMailQueued: (!staffId && action === "approve") || row.activationMailQueued, assignedTo: action === "claim" ? actorId : row.assignedTo, updatedAt: new Date(),
      invitationHash: token ? digest(token) : null, invitationExpiresAt: token ? new Date(Date.now() + 72 * 3600000) : null }).where(eq(applications.id, id));
    if (staffId && requestId) {
      await tx.insert(events).values({ id: requestId, applicationId: id, platformStaffId: staffId, action,
        fromStatus: row.status, toStatus: status, note, mailTemplate: template, mailDelivery: provider ? "pending" : "manual" });
      return { status, organizationId, eventId: requestId, token, contactEmail, businessName: row.businessName, mailLanguage, paymentPending };
    }
    const eventId = await append(tx, id, actorId, action, row.status, status, note);
    return { status, organizationId, token, eventId, contactEmail, businessName: row.businessName, mailLanguage };
  });
  if (staffId && mailAction) {
    if (!("businessName" in result) || !result.businessName || !result.eventId || !result.contactEmail) {
      res.json(result); return;
    }
    const { token, contactEmail, businessName, eventId, status, organizationId, mailLanguage, paymentPending } = result;
    const invitationPath = token ? "/betriebsantrag/vollantrag#" + token : undefined;
    if (!provider) {
      res.json({ status, organizationId, eventId, invitationPath, delivery: "manual" });
      return;
    }
    let delivery: "captured" | "sent" | "failed" = mode === "capture" ? "captured" : "sent";
    try {
      const link = invitationPath || mailAction === "approve" ? new URL(invitationPath ?? "/unternehmen/" + organizationId, onboardingOrigin()).href : undefined;
      await provider(eventId, { to: contactEmail, calendar: "", ...renderApplicationMail(mailAction, mailLanguage ?? "de", businessName, { note, link, paymentPending }) });
    } catch { delivery = "failed"; }
    await db.update(events).set({ mailDelivery: delivery }).where(eq(events.id, eventId));
    res.json({ status, organizationId, eventId, invitationPath, delivery });
    return;
  }
  const { token, contactEmail, businessName, mailLanguage, paymentPending: _paymentPending, ...outcome } = result;
  if (!token) { res.json(outcome); return; }
  let delivery = "manual";
  const invitationPath = "/betriebsantrag/vollantrag#" + token;
  try {
    const provider = configuredBookingEmailProvider();
    if (provider && contactEmail && businessName) {
      const url = new URL(invitationPath, onboardingOrigin()).href;
      await provider(outcome.eventId!, { to: contactEmail, calendar: "",
        ...renderApplicationMail("invite", mailLanguage ?? "de", businessName, { link: url }) });
      delivery = "sent";
    }
  } catch {
    delivery = "failed";
  }
  res.json({ ...outcome, invitationPath, delivery });
});

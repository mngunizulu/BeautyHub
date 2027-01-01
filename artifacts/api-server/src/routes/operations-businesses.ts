import { invoiceNumber } from "../services/subscription-invoices";
import { demoDuration } from "../services/demo-access";
import { tariffCodes } from "../services/tariff-catalog";
import { and, asc, desc, eq, gt, isNull, lt, not, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { businessApplicationPayments as payments, businessApplications, db, demoSettings, locations, organizations, platformBusinessAudit, platformInvoices, saasSubscriptions, subscriptionInvoices } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { csvLabel } from "../lib/csv";
import { saasDay } from "../services/saas-subscriptions";
import { paymentSignal } from "../services/payment-signal";
import { raw, Router } from "express";
import { PDFDocument } from "pdf-lib";

// Mount only inside operationsRouter, after its /ops authentication gate.
export const operationsBusinessesRouter = Router();

const path = "/ops/businesses";

const filters = z.strictObject({
  search: z.string().trim().max(120).default(""),
  plan: z.enum(["starter", "professional", "business_pro", "enterprise", "demo", "none"]).optional(),
  payment: z.enum(["setup", "ready", "queued", "processing", "action_required", "failed", "paid", "review", "pending", "unknown"]).optional(),
  sort: z.enum(["name", "plan", "payment"]).default("name"),
});

function businesses(query: z.infer<typeof filters>, limit: number, offset = 0) {
  const activeDemo = gt(organizations.demoAccessEndsAt, new Date());
  const payment = sql<string>`coalesce(${payments.status}, case when ${organizations.firstPaymentPending} then 'pending' else 'unknown' end)`;
  const plan = sql<string>`coalesce(${saasSubscriptions.planCode}, '')`;
  const oldest = db.select({ id: platformInvoices.id, dueOn: platformInvoices.dueOn, reference: platformInvoices.reference })
    .from(platformInvoices).where(and(eq(platformInvoices.organizationId, organizations.id), isNull(platformInvoices.paidAt)))
    .orderBy(asc(platformInvoices.dueOn), asc(platformInvoices.id)).limit(1).as("oldest_invoice");
  return db.select({
    id: organizations.id, name: organizations.name, firstPaymentPending: organizations.firstPaymentPending,
    demoAccessEndsAt: organizations.demoAccessEndsAt, demoPlanCode: organizations.demoPlanCode, demoRequest: organizations.demoRequestedPlanCode, demoApplicationOnly: organizations.demoApplicationOnly, demoActive: sql<boolean>`coalesce(${activeDemo}, false)`,
    plan: saasSubscriptions.planCode, subscriptionState: sql<string | null>`case
      when ${saasSubscriptions.cancelAtPeriodEnd} and ${saasSubscriptions.periodEndsAt} <= now() then 'cancelled'
      when ${saasSubscriptions.state} <> 'cancelled' and ${saasSubscriptions.periodEndsAt} <= now() then 'expired'
      else ${saasSubscriptions.state} end`,
    invoiceId: oldest.id, dueOn: oldest.dueOn, invoiceReference: oldest.reference,
    daysOverdue: sql<number | null>`(now() at time zone 'Europe/Berlin')::date - ${oldest.dueOn}`,
    payment, locationCount: db.$count(locations, eq(locations.organizationId, organizations.id)),
  }).from(organizations).leftJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
    .leftJoin(businessApplications, eq(businessApplications.organizationId, organizations.id))
    .leftJoin(payments, eq(payments.applicationId, businessApplications.id))
    .leftJoinLateral(oldest, sql`true`)
    .where(and(not(organizations.isDemo),
      query.search ? sql`strpos(lower(${organizations.name}), lower(${query.search})) > 0` : undefined,
      query.plan === "demo" ? activeDemo : query.plan === "none" ? isNull(saasSubscriptions.planCode)
        : query.plan ? eq(saasSubscriptions.planCode, query.plan) : undefined,
      query.payment ? eq(payment, query.payment) : undefined,
    )).orderBy(...(query.sort === "name" ? [] : [asc(query.sort === "plan" ? plan : payment)]),
      asc(organizations.name), asc(organizations.id)).limit(limit).offset(offset);
}

operationsBusinessesRouter.use(path, (_req, res, next) => {
  const staff = res.locals.platformStaff as { isOwner: boolean; roles: readonly string[] };
  if (!staff || !staff.isOwner && !staff.roles.some((role) => role === "billing" || role === "onboarding"))
    throw new HttpError(403, "Berechtigung fÃ¼r die Betriebsverwaltung erforderlich.", "OPS_ACCESS_REQUIRED");
  next();
});

operationsBusinessesRouter.get(path, async (req, res) => {
  const { offset, ...query } = input(filters.extend({ offset: z.coerce.number().int().min(0).max(1000000).default(0) }), req.query);
  const items = await businesses(query, 21, offset);
  res.json({ rows: items.slice(0, 20).map((item) => ({ ...item, paymentSignal: paymentSignal(item.daysOverdue) })), hasMore: items.length > 20, previewDays: await demoDuration(), canEditDemoDuration: res.locals.platformStaff.isOwner });
});

operationsBusinessesRouter.get(path + "/export", async (req, res) => {
  const staff = res.locals.platformStaff as { id: string; isOwner: boolean; roles: readonly string[] };
  if (!staff.isOwner && !staff.roles.includes("billing")) throw new HttpError(403, "Abrechnungszugriff erforderlich.", "OPS_ACCESS_REQUIRED");
  const query = input(filters, req.query);
  const items = await businesses(query, 5001);
  if (items.length > 5000) throw new HttpError(422, "Bitte grenze den Export auf hÃ¶chstens 5.000 Betriebe ein.");
  await db.insert(platformBusinessAudit).values({ staffId: staff.id, action: "csv_export", rowCount: items.length });
  const lines = [
    "Betriebs-ID;Betrieb;Tarif;Abostatus;Demo aktiv;Demo endet am (UTC);Erstzahlung;FÃ¤lligkeit;ÃœberfÃ¤llige Tage;Zahlungsampel;Standorte",
    ...items.map((item) => [item.id, item.name, item.plan ?? "", item.subscriptionState ?? "",
      item.demoActive ? "Ja" : "Nein", item.demoAccessEndsAt?.toISOString() ?? "", item.payment, item.dueOn ?? "", item.daysOverdue === null ? "" : String(Math.max(0, item.daysOverdue)),
      { unknown: "Unbekannt", normal: "Ohne Warnstufe", orange: "Orange", red: "Rot" }[paymentSignal(item.daysOverdue)], String(item.locationCount)].map(csvLabel).join(";")),
  ];
  res.setHeader("Content-Disposition", 'attachment; filename="bookity-betriebe.csv"');
  res.type("text/csv").send("\uFEFF" + lines.join("\r\n") + "\r\n");
});

operationsBusinessesRouter.put(path + "/:id/demo/:requestId", async (req, res) => {
  const staff = res.locals.platformStaff as { id: string; isOwner: boolean; roles: readonly string[] };
  if (!staff.isOwner && !staff.roles.includes("onboarding")) throw new HttpError(403, "Betriebsbetreuung erforderlich.", "OPS_ACCESS_REQUIRED");
  const id = uuid(req.params.id);
  const requestId = uuid(req.params.requestId);
  const { planCode } = input(z.strictObject({ planCode: z.enum(tariffCodes).default("business_pro") }), req.body);
  const expiresAt = await db.transaction(async (tx) => {
    const [company] = await tx.select().from(organizations).where(eq(organizations.id, id)).for("update");
    if (!company || company.isDemo) throw new HttpError(404, "Betrieb nicht gefunden.");
    const [prior] = await tx.select().from(platformBusinessAudit).where(eq(platformBusinessAudit.id, requestId));
    if (prior) {
      if (prior.action !== "demo_granted" || prior.organizationId !== id || prior.staffId !== staff.id || (prior.demoPlanCode ?? "business_pro") !== planCode)
        throw new HttpError(409, "Diese Vorgangs-ID wurde bereits verwendet.");
      return prior.demoEndsAt;
    }
    const now = new Date();
    if (company.firstPaymentPending || company.suspendedAt || company.demoApplicationOnly)
      throw new HttpError(409, "Der Demo-Zugang ist fÃ¼r freigegebene Betriebe ohne offene Erstzahlung verfÃ¼gbar.");
    if (company.demoAccessEndsAt && company.demoAccessEndsAt > now)
      throw new HttpError(409, "Der Demo-Zugang ist bereits aktiv.");
    const demoEndsAt = new Date(+now + await demoDuration(tx) * saasDay);
    await tx.insert(platformBusinessAudit).values({ id: requestId, organizationId: id, staffId: staff.id, action: "demo_granted", demoEndsAt, demoPlanCode: planCode });
    await tx.update(organizations).set({ demoAccessEndsAt: demoEndsAt, demoPlanCode: planCode }).where(eq(organizations.id, id));
    return demoEndsAt;
  });
  res.json({ expiresAt });
});


function billingStaff(res: import("express").Response) {
  const staff = res.locals.platformStaff as { id: string; isOwner: boolean; roles: readonly string[] };
  if (!staff.isOwner && !staff.roles.includes("billing"))
    throw new HttpError(403, "Abrechnungszugriff erforderlich.", "OPS_ACCESS_REQUIRED");
  return staff.id;
}

const externalInvoiceMetadata = z.strictObject({ reference: z.string().trim().min(1).max(100), dueOn: z.iso.date() });

operationsBusinessesRouter.post(path + "/:id/invoices", (_req, res, next) => {
  billingStaff(res);
  next();
}, raw({ type: "application/pdf", limit: "3mb", inflate: false }), async (req, res) => {
  const recordedBy = billingStaff(res);
  const organizationId = uuid(req.params.id);
  let metadata: unknown = req.body;
  let pdf: Buffer | undefined;
  if (req.is("application/pdf")) {
    try {
      metadata = JSON.parse(decodeURIComponent(req.get("Bookity-Invoice-Metadata") ?? ""));
    } catch { throw new HttpError(400, "Rechnungsnummer und Fälligkeit fehlen oder sind ungültig."); }
    if (!Buffer.isBuffer(req.body) || req.body.subarray(0, 5).toString() !== "%PDF-")
      throw new HttpError(400, "Bitte lade eine gültige PDF-Rechnung hoch.");
    pdf = req.body;
    try {
      const document = await PDFDocument.load(pdf, { updateMetadata: false, throwOnInvalidObject: true });
      if (document.getPageCount() < 1) throw new Error("Empty PDF");
    } catch { throw new HttpError(400, "Die Datei muss ein lesbares PDF ohne Passwortschutz sein."); }
  }
  const data = input(externalInvoiceMetadata, metadata);
  const [business] = await db.select({ id: organizations.id }).from(organizations)
    .where(and(eq(organizations.id, organizationId), not(organizations.isDemo)));
  if (!business) throw new HttpError(404, "Betrieb nicht gefunden.");
  const [invoice] = await db.insert(platformInvoices).values({ ...data, organizationId, recordedBy, pdf })
    .onConflictDoNothing({ target: [platformInvoices.organizationId, platformInvoices.reference] }).returning({ id: platformInvoices.id });
  if (!invoice) throw new HttpError(409, "Diese Rechnungsnummer wurde bereits erfasst.");
  res.status(201).json(invoice);
});

operationsBusinessesRouter.put(path + "/:id/invoices/:invoiceId/paid", async (req, res) => {
  const paidBy = billingStaff(res);
  const organizationId = uuid(req.params.id);
  const id = uuid(req.params.invoiceId);
  input(z.strictObject({}), req.body);
  const invoice = and(eq(platformInvoices.id, id), eq(platformInvoices.organizationId, organizationId));
  const [exists] = await db.select({ id: platformInvoices.id }).from(platformInvoices).where(invoice);
  if (!exists) throw new HttpError(404, "Rechnung nicht gefunden.");
  await db.update(platformInvoices).set({ paidAt: new Date(), paidBy }).where(and(invoice, isNull(platformInvoices.paidAt)));
  res.json({ id });
});

operationsBusinessesRouter.put(path + "/demo-settings", async (req, res) => {
  const staff = res.locals.platformStaff;
  if (!staff.isOwner) throw new HttpError(403, "Nur Plattform-Owner kÃ¶nnen die Standarddauer Ã¤ndern.");
  const { days } = input(z.strictObject({ days: z.number().int().min(1).max(90) }), req.body);
  await db.insert(demoSettings).values({ days, staffId: staff.id });
  res.status(204).end();
});

const archive = "/ops/businesses/subscription-invoices";
operationsBusinessesRouter.use(archive, (_req, res, next) => {
  const staff = res.locals.platformStaff as { isOwner: boolean; roles: readonly string[] };
  if (!staff.isOwner && !staff.roles.includes("billing")) throw new HttpError(403, "Abrechnungszugriff erforderlich.");
  res.set("Cache-Control", "no-store");
  next();
});

operationsBusinessesRouter.get(archive, async (req, res) => {
  const { before } = input(z.strictObject({ before: z.coerce.number().int().positive().optional() }), req.query);
  const rows = await db.select({ id: subscriptionInvoices.id, sequence: subscriptionInvoices.sequence, documentNumber: subscriptionInvoices.documentNumber,
    name: subscriptionInvoices.customerName, amountCents: subscriptionInvoices.amountCents,
    issuedAt: subscriptionInvoices.issuedAt, state: subscriptionInvoices.state }).from(subscriptionInvoices)
    .where(before === undefined ? undefined : lt(subscriptionInvoices.sequence, before))
    .orderBy(desc(subscriptionInvoices.sequence)).limit(21);
  const page = rows.slice(0, 20);
  res.json({ rows: page.map(({ sequence, documentNumber, ...row }) => ({ ...row, number: invoiceNumber(sequence, documentNumber) })),
    next: rows.length > 20 ? page.at(-1)?.sequence : null });
});

operationsBusinessesRouter.get(archive + "/:invoiceId", async (req, res) => {
  const [invoice] = await db.select({ content: subscriptionInvoices.content, sequence: subscriptionInvoices.sequence, documentNumber: subscriptionInvoices.documentNumber,
    organizationId: subscriptionInvoices.organizationId }).from(subscriptionInvoices)
    .where(eq(subscriptionInvoices.id, uuid(req.params.invoiceId)));
  if (!invoice?.content) throw new HttpError(404, "Abo-Rechnung nicht gefunden.");
  // The downloaded artifact is the same PDF passed to the email provider.
  res.attachment("Bookity-" + invoiceNumber(invoice.sequence, invoice.documentNumber) + ".pdf").type("application/pdf").send(invoice.content);
});

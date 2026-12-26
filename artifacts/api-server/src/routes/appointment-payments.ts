import { requireSaasFeature } from "../services/saas-entitlements";
import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { RecordAppointmentPaymentBody, RecordAppointmentRefundBody } from "@workspace/api-zod";
import { auditEvents, appointmentPayments, appointmentRefunds, bookingEvents, bookingVoucherCredits, customerPackages, db, inventoryMovements, inventoryProducts, locations, packageUses, posVouchers, reservations, retailRefunds, retailSales, servicePackages } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { simulatedAppointmentPayments } from "../lib/payments";
import { requireStaffPermission } from "./staff-access";
import { requireAccountDomain, requireSettledBusiness, allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import { eligibleVoucher, voucherCodeInput } from "../services/voucher-eligibility";
import type { BookingTransaction } from "../services/booking-quote";

export const appointmentPaymentsRouter: IRouter = Router();
const path = "/organizations/:organizationId/booking-calendar/:id/payments";
appointmentPaymentsRouter.use(path, requireAuthentication, requireOrganization, requireSettledBusiness);

const dailyPath = "/organizations/:organizationId/locations/:locationId/appointment-transactions";
appointmentPaymentsRouter.get(dailyPath, requireAuthentication, requireOrganization, allowRoles("owner", "manager"), async (req, res) => {
  const locationId = uuid(req.params.locationId);
  const organizationId = tenantId(req);
  const query = input(z.strictObject({
    date: z.iso.date(),
    page: z.string().regex(/^[0-9]{1,5}$/).default("0").transform(Number),
  }), req.query);
  const report = await db.transaction(async (tx) => {
    const [location] = await tx.select({ timezone: locations.timezone }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, organizationId)));
    if (!location) throw new HttpError(404, "Standort nicht gefunden.");
    const result = await tx.execute(sql`
      WITH bounds AS (
        SELECT (${query.date}::date::timestamp AT TIME ZONE ${location.timezone}) AS starts,
          ((${query.date}::date + 1)::timestamp AT TIME ZONE ${location.timezone}) AS ends
      ), movements AS (
        SELECT p.id, p.booking_id AS "bookingId", p.id AS "paymentId",
          p.created_at AS "recordedAt", p.method, p.kind, p.amount_cents AS "amountCents", p.discount_cents AS "discountCents"
        FROM appointment_payments p
        JOIN bookings b ON b.id = p.booking_id CROSS JOIN bounds
        WHERE b.location_id = ${locationId} AND p.created_at >= bounds.starts AND p.created_at < bounds.ends
        UNION ALL
        SELECT r.id, p.booking_id AS "bookingId", p.id AS "paymentId",
          r.created_at AS "recordedAt", p.method, 'refund' AS kind, r.amount_cents AS "amountCents", 0 AS "discountCents"
        FROM appointment_refunds r
        JOIN appointment_payments p ON p.id = r.payment_id
        JOIN bookings b ON b.id = p.booking_id CROSS JOIN bounds
        WHERE b.location_id = ${locationId} AND r.created_at >= bounds.starts AND r.created_at < bounds.ends
        UNION ALL
        SELECT sale.id, NULL::uuid AS "bookingId", sale.id AS "paymentId",
          sale.created_at AS "recordedAt", sale.method, 'retail' AS kind, sale.amount_cents AS "amountCents", sale.discount_cents AS "discountCents"
        FROM retail_sales sale CROSS JOIN bounds
        WHERE sale.location_id = ${locationId} AND sale.created_at >= bounds.starts AND sale.created_at < bounds.ends
        UNION ALL
        SELECT r.id, NULL::uuid, sale.id, r.created_at, sale.method, 'retail_refund', r.amount_cents, 0
        FROM retail_refunds r JOIN retail_sales sale ON sale.id = r.sale_id CROSS JOIN bounds
        WHERE sale.location_id = ${locationId} AND r.created_at >= bounds.starts AND r.created_at < bounds.ends
      ), current_page AS (
        SELECT * FROM movements ORDER BY "recordedAt" DESC, id DESC, kind LIMIT 50 OFFSET ${query.page * 50}
      ), totals AS (
        SELECT method, sum(CASE WHEN kind not in ('refund', 'retail_refund') THEN "amountCents" ELSE 0 END) AS "receivedCents",
          sum(CASE WHEN kind in ('refund', 'retail_refund') THEN "amountCents" ELSE 0 END) AS "refundedCents", sum("discountCents") AS "discountCents"
        FROM movements GROUP BY method ORDER BY method
      )
      SELECT (SELECT count(*)::int FROM movements) AS count,
        coalesce((SELECT jsonb_agg(current_page ORDER BY "recordedAt" DESC, id DESC, kind) FROM current_page), '[]') AS entries,
        coalesce((SELECT jsonb_agg(totals ORDER BY method) FROM totals), '[]') AS totals
    `);
    return { ...result.rows[0], date: query.date, timezone: location.timezone, currency: "EUR" };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json(report);
});


const vouchersPath = "/organizations/:organizationId/pos-vouchers";
appointmentPaymentsRouter.use(vouchersPath, requireAuthentication, requireOrganization, requireSettledBusiness, allowRoles("owner", "manager"));

appointmentPaymentsRouter.get(vouchersPath, async (req, res) => {
  const vouchers = await db.select().from(posVouchers).where(and(eq(posVouchers.organizationId, tenantId(req)), eq(posVouchers.loyaltyOnly, false)))
    .orderBy(posVouchers.redeemedAt, posVouchers.code).limit(100);
  res.set("Cache-Control", "no-store").json(vouchers);
});

appointmentPaymentsRouter.post(vouchersPath, requireSaasFeature("voucherIssuance"), async (req, res) => {
  const data = input(z.strictObject({
    code: voucherCodeInput, discountCents: z.number().int().positive().max(2147483647),
    expiresAt: z.iso.datetime().optional(),
  }), req.body);
  const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
  if (expiresAt && +expiresAt <= Date.now()) throw new HttpError(400, "Das Ablaufdatum muss in der Zukunft liegen.");
  const [entry] = await db.insert(posVouchers).values({ ...data, expiresAt, organizationId: tenantId(req) })
    .onConflictDoNothing({ target: [posVouchers.organizationId, posVouchers.code] }).returning();
  if (!entry) throw new HttpError(409, "Gutscheincode ist bereits vergeben.");
  res.status(201).json(entry);
});

appointmentPaymentsRouter.post(vouchersPath + "/gifts", requireSaasFeature("voucherIssuance"), async (req, res) => {
  const { discountCents, requestId } = input(z.strictObject({
    discountCents: z.number().int().min(1).max(100000), requestId: z.uuid(),
  }), req.body);
  const organizationId = tenantId(req);
  const code = "GESCHENK-" + requestId.replaceAll("-", "").toUpperCase().slice(0, 23);
  const [created] = await db.insert(posVouchers).values({ organizationId, discountCents, isGift: true, code })
    .onConflictDoNothing({ target: [posVouchers.organizationId, posVouchers.code] }).returning();
  if (created) {
    res.status(201).json(created);
    return;
  }
  const [prior] = await db.select().from(posVouchers)
    .where(and(eq(posVouchers.organizationId, organizationId), eq(posVouchers.code, code)));
  if (!prior?.isGift || prior.discountCents !== discountCents) throw new HttpError(409, "Geschenkschlüssel bereits verwendet.");
  res.json(prior);
});

appointmentPaymentsRouter.get(vouchersPath + "/:code", async (req, res) => {
  const code = input(voucherCodeInput, req.params.code);
  const [voucher] = await db.select().from(posVouchers).where(and(eq(posVouchers.organizationId, tenantId(req)), eq(posVouchers.code, code)));
  if (!voucher || voucher.redeemedAt || (voucher.expiresAt && +voucher.expiresAt <= Date.now())) {
    throw new HttpError(404, "Gutschein ist nicht verfuegbar.");
  }
  res.set("Cache-Control", "no-store").json({ code: voucher.code, discountCents: voucher.remainingCents ?? voucher.discountCents });
});

async function redeemVoucher(tx: BookingTransaction, organizationId: string, code: string, customerId?: string | null) {
  const [voucher] = await tx.select().from(posVouchers)
    .where(eligibleVoucher(tx, organizationId, code, customerId)).for("update");
  if (!voucher) throw new HttpError(409, "Gutschein ist nicht verfuegbar.");
  await tx.update(posVouchers).set({ redeemedAt: new Date(), remainingCents: voucher.isGift ? 0 : null })
    .where(eq(posVouchers.id, voucher.id));
  return { ...voucher, discountCents: voucher.remainingCents ?? voucher.discountCents };
}

async function appointmentBalance(tx: BookingTransaction, organizationId: string, bookingId: string, lock = false) {
  const lookup = tx.select({ booking: reservations }).from(reservations)
    .innerJoin(locations, eq(locations.id, reservations.locationId))
    .where(and(eq(reservations.id, bookingId), eq(locations.organizationId, organizationId)));
  const [row] = await (lock ? lookup.for("update", { of: reservations }) : lookup);
  if (!row) throw new HttpError(404, "Termin nicht gefunden.");
  return appointmentLedger(tx, row.booking);
}

async function appointmentLedger(tx: BookingTransaction, booking: typeof reservations.$inferSelect) {
  const bookingId = booking.id;
  const entries = await tx.select().from(appointmentPayments).where(eq(appointmentPayments.bookingId, bookingId))
    .orderBy(desc(appointmentPayments.createdAt), desc(appointmentPayments.id));
  const refunds = entries.length ? await tx.select().from(appointmentRefunds)
    .where(inArray(appointmentRefunds.paymentId, entries.map(({ id }) => id)))
    .orderBy(desc(appointmentRefunds.createdAt), desc(appointmentRefunds.id)) : [];
  const [coverage] = await tx.select({ coveredCents: packageUses.coveredCents }).from(packageUses)
    .where(eq(packageUses.bookingId, bookingId));
  const packageCoveredCents = coverage?.coveredCents ?? 0;
  const refundedCents = refunds.reduce((sum, entry) => sum + entry.amountCents, 0);
  const paidCents = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const [cancellation] = booking.status === "cancelled" && booking.bundleCheckout
    ? await tx.select({ fee: bookingEvents.estimatedFeeCents, credit: bookingVoucherCredits.amountCents })
      .from(bookingEvents).leftJoin(bookingVoucherCredits, eq(bookingVoucherCredits.bookingId, bookingEvents.bookingId))
      .where(and(eq(bookingEvents.bookingId, bookingId), eq(bookingEvents.kind, "cancelled"))).limit(1) : [];
  return { ...ledgerAmounts(booking, { paidCents, refundedCents, packageCoveredCents, ...cancellation,
    discounts: entries.reduce((sum, entry) => sum + entry.discountCents, 0) }), booking, entries, refunds };
}

type LedgerBooking = Pick<typeof reservations.$inferSelect, "id" | "priceCents" | "status" | "bundleCheckout">;

function ledgerAmounts(booking: LedgerBooking, amounts: {
  paidCents: number; refundedCents: number; discounts: number; packageCoveredCents: number; fee?: number | null; credit?: number | null;
}) {
  const { paidCents, refundedCents, packageCoveredCents } = amounts;
  const voucher = booking.bundleCheckout?.voucher;
  const cancelledCheckout = booking.status === "cancelled" && !!booking.bundleCheckout;
  const applied = booking.status === "cancelled" && voucher?.remainingGiftCents == null ? 0 : voucher?.appliedCents ?? 0;
  const baseCents = cancelledCheckout ? amounts.fee ?? 0 : booking.priceCents;
  const checkoutCredit = cancelledCheckout ? amounts.credit ?? 0 : 0;
  const discountCents = amounts.discounts + Math.min(baseCents, applied - checkoutCredit);
  const outstandingCents = baseCents - paidCents - discountCents - packageCoveredCents;
  return { booking, refundedCents, paidCents, discountCents, packageCoveredCents, checkoutCredit,
    outstandingCents: cancelledCheckout ? Math.max(0, outstandingCents) : outstandingCents };
}

export async function appointmentPaymentSummaries<T extends LedgerBooking>(tx: BookingTransaction, bookings: T[]) {
  if (!bookings.length) return [];
  const ids = bookings.map(({ id }) => id);
  const cancelled = bookings.filter((booking) => booking.status === "cancelled" && booking.bundleCheckout).map(({ id }) => id);
  const collected = await tx.select({ id: appointmentPayments.bookingId, paidCents: sql<number>`sum(${appointmentPayments.amountCents})`.mapWith(Number),
      discounts: sql<number>`sum(${appointmentPayments.discountCents})`.mapWith(Number) }).from(appointmentPayments)
      .where(inArray(appointmentPayments.bookingId, ids)).groupBy(appointmentPayments.bookingId);
  const refunded = await tx.select({ id: appointmentPayments.bookingId, cents: sql<number>`sum(${appointmentRefunds.amountCents})`.mapWith(Number) })
      .from(appointmentRefunds).innerJoin(appointmentPayments, eq(appointmentRefunds.paymentId, appointmentPayments.id))
      .where(inArray(appointmentPayments.bookingId, ids)).groupBy(appointmentPayments.bookingId);
  const coverage = await tx.select({ id: packageUses.bookingId, cents: packageUses.coveredCents }).from(packageUses).where(inArray(packageUses.bookingId, ids));
  const cancellations = cancelled.length ? await tx.select({ id: bookingEvents.bookingId, fee: bookingEvents.estimatedFeeCents, credit: bookingVoucherCredits.amountCents })
      .from(bookingEvents).leftJoin(bookingVoucherCredits, eq(bookingVoucherCredits.bookingId, bookingEvents.bookingId))
      .where(and(inArray(bookingEvents.bookingId, cancelled), eq(bookingEvents.kind, "cancelled"))) : [];
  const paidById = new Map(collected.map((entry) => [entry.id, entry]));
  const refundedById = new Map(refunded.map(({ id, cents }) => [id, cents]));
  const coverageById = new Map(coverage.map(({ id, cents }) => [id, cents]));
  const cancellationById = new Map(cancellations.map((entry) => [entry.id, entry]));
  return bookings.map((booking) => {
    const paid = paidById.get(booking.id);
    return { ...booking, payment: paymentSummary(ledgerAmounts(booking, {
      paidCents: paid?.paidCents ?? 0, discounts: paid?.discounts ?? 0, refundedCents: refundedById.get(booking.id) ?? 0,
      packageCoveredCents: coverageById.get(booking.id) ?? 0, ...cancellationById.get(booking.id),
    })) };
  });
}

function paymentSummary(ledger: ReturnType<typeof ledgerAmounts>) {
  const { booking, paidCents, refundedCents, outstandingCents } = ledger;
  const paymentStatus = refundedCents > 0
    ? refundedCents >= paidCents ? "refunded" : "partially_refunded"
    : outstandingCents > 0
      ? booking.status === "no_show" ? "review_required" : paidCents > 0 ? "partially_paid" : "due_in_person"
      : paidCents > 0 ? "paid" : "no_amount_due";
  return { paymentStatus, outstandingCents: Math.max(0, outstandingCents), paidCents, refundedCents };
}

appointmentPaymentsRouter.get("/me/bookings/:id/payment-history", requireAuthentication, requireAccountDomain("consumer"), async (req, res) => {
  const bookingId = uuid(req.params.id);
  const result = await db.transaction(async (tx) => {
    const [booking] = await tx.select().from(reservations)
      .where(and(eq(reservations.id, bookingId), eq(reservations.userId, req.identity!.id)));
    if (!booking) throw new HttpError(404, "Termin nicht gefunden.");
    const ledger = await appointmentLedger(tx, booking);
    const payments = ledger.entries.map(({ id, kind, method, amountCents, discountCents, createdAt }) =>
      ({ id, kind, method, amountCents, discountCents, createdAt }));
    const refunds = ledger.refunds.map(({ id, paymentId, amountCents, createdAt }) => ({ id, paymentId, amountCents, createdAt }));
    return { currency: "EUR", payments, refunds, packageCoveredCents: ledger.packageCoveredCents,
      ...(booking.bundleCheckout ? {
        bundleCheckout: booking.bundleCheckout,
        payment: paymentSummary(ledger),
      } : {}),
      ...(ledger.checkoutCredit ? { voucherCreditCents: ledger.checkoutCredit } : {}),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.setHeader("Cache-Control", "no-store");
  res.json(result);
});

appointmentPaymentsRouter.get(path, async (req, res) => {
  const ledger = await db.transaction(
    async (tx) => {
      const ledger = await appointmentBalance(tx, tenantId(req), uuid(req.params.id));
      await requireStaffPermission(req, "payments.record", ledger.booking.locationId, tx);
      return ledger;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  const { entries, refunds, refundedCents, paidCents, discountCents, outstandingCents, packageCoveredCents } = ledger;
  res.set("Cache-Control", "no-store").json({
    entries, refunds, refundedCents, paidCents, discountCents, outstandingCents, packageCoveredCents, currency: "EUR",
    ...(ledger.booking.bundleCheckout ? { payment: paymentSummary(ledger) } : {}),
  });
});

appointmentPaymentsRouter.post(path + "/package", allowRoles("owner", "manager"), async (req, res) => {
  const bookingId = uuid(req.params.id);
  const organizationId = tenantId(req);
  await db.transaction(async (tx) => {
    const balance = await appointmentBalance(tx, organizationId, bookingId, true);
    if (balance.packageCoveredCents) return;
    const { booking } = balance;
    const item = booking.items[0];
    if (booking.status !== "completed" || !booking.userId || !item || booking.items.length !== 1 ||
        item.variantId || balance.entries.length || balance.outstandingCents <= 0) {
      throw new HttpError(409, "Dieser Termin kann nicht mit einem Paket bezahlt werden.");
    }
    const [eligible] = await tx.select({ id: customerPackages.id }).from(customerPackages)
      .innerJoin(servicePackages, eq(servicePackages.id, customerPackages.packageId))
      .where(and(eq(servicePackages.organizationId, organizationId), eq(servicePackages.serviceId, item.serviceId),
        eq(customerPackages.userId, booking.userId), gt(customerPackages.remaining, 0),
        gt(customerPackages.expiresAt, sql`clock_timestamp()`)))
      .orderBy(asc(customerPackages.expiresAt), asc(customerPackages.id)).limit(1).for("update", { of: customerPackages });
    if (!eligible) throw new HttpError(409, "Kein passendes gültiges Paket mit freien Terminen.");
    await tx.update(customerPackages).set({ remaining: sql`${customerPackages.remaining} - 1` })
      .where(eq(customerPackages.id, eligible.id));
    await tx.insert(packageUses).values({ bookingId, customerPackageId: eligible.id, actorId: req.identity!.id,
      coveredCents: balance.outstandingCents });
  });
  res.status(204).end();
});

appointmentPaymentsRouter.post(path, async (req, res) => {
  const bookingId = uuid(req.params.id);
  const data = input(RecordAppointmentPaymentBody.extend({
    discountReason: z.string().trim().min(1).max(240).optional(), voucherCode: voucherCodeInput.optional(),
  }).strict(), req.body);
  const manualDiscount = data.discountCents ?? 0;
  const discountReason = data.voucherCode ? "Gutschein " + data.voucherCode : data.discountReason ?? null;
  const requestedDiscount = manualDiscount > 0 || !!data.voucherCode;
  if (req.organizationRole === "employee" && requestedDiscount) throw new HttpError(403, "Rabatte benötigen Leitungsrechte.");
  if (data.voucherCode && (manualDiscount > 0 || data.discountReason)) throw new HttpError(400, "Bitte Gutschein oder manuellen Rabatt waehlen.");
  if (requestedDiscount !== (discountReason !== null) || (data.kind !== "settlement" && requestedDiscount)) {
    throw new HttpError(400, "Ein Rabatt erfordert eine Restzahlung und einen Grund.");
  }
  const result = await db.transaction(async (tx) => {
    const balance = await appointmentBalance(tx, tenantId(req), bookingId, true);
    await requireStaffPermission(req, "payments.record", balance.booking.locationId, tx);
    const existing = balance.entries.find((entry) => entry.idempotencyKey === data.idempotencyKey);
    if (existing) {
      if (existing.amountCents !== data.amountCents || existing.kind !== data.kind || existing.method !== data.method ||
        (!data.voucherCode && existing.discountCents !== manualDiscount) || existing.discountReason !== discountReason || existing.voucherCode !== (data.voucherCode ?? null)) {
        throw new HttpError(409, "Dieser Zahlungsschl\u00fcssel wurde bereits verwendet.");
      }
      return { created: false, entry: existing };
    }
    if (balance.booking.bundleCheckout?.voucher && requestedDiscount) {
      throw new HttpError(409, "Für diesen Termin wurde bereits ein Gutschein angewendet.");
    }
    const voucher = data.voucherCode ? await redeemVoucher(tx, tenantId(req), data.voucherCode, balance.booking.userId) : undefined;
    const discountCents = voucher?.discountCents ?? manualDiscount;
    const allowed = data.kind === "deposit"
      ? balance.booking.status === "confirmed" && data.amountCents <= balance.outstandingCents
      : balance.booking.status === "completed" && data.amountCents === balance.outstandingCents - discountCents;
    if (!allowed) throw new HttpError(409, "Zahlung passt nicht zum Terminstatus oder offenen Betrag.");
    const [entry] = await tx.insert(appointmentPayments).values({
      ...data, discountCents, discountReason, voucherId: voucher?.id, bookingId, actorId: req.identity!.id,
      providerReference: data.method === "simulated_card"
        ? simulatedAppointmentPayments.reference({ ...data, bookingId, currency: "EUR" }) : null,
    }).returning();
    await tx.insert(auditEvents).values({ organizationId: tenantId(req), actorId: req.identity!.id,
      targetId: entry!.id, action: "appointment.payment_recorded" });
    return { created: true, entry };
  });
  res.status(result.created ? 201 : 200).json(result.entry);
});

appointmentPaymentsRouter.post(path + "/:paymentId/refunds", allowRoles("owner", "manager"), async (req, res) => {
  const bookingId = uuid(req.params.id);
  const paymentId = uuid(req.params.paymentId);
  const data = input(RecordAppointmentRefundBody.extend({ reason: z.string().trim().min(1).max(240) }).strict(), req.body);
  const result = await db.transaction(async (tx) => {
    const balance = await appointmentBalance(tx, tenantId(req), bookingId, true);
    const payment = balance.entries.find(({ id }) => id === paymentId);
    if (!payment) throw new HttpError(404, "Zahlung nicht gefunden.");
    const refunds = balance.refunds.filter((entry) => entry.paymentId === paymentId);
    const existing = refunds.find((entry) => entry.idempotencyKey === data.idempotencyKey);
    if (existing) {
      if (existing.amountCents !== data.amountCents || existing.reason !== data.reason) {
        throw new HttpError(409, "Dieser Erstattungsschl\u00fcssel wurde bereits verwendet.");
      }
      return { entry: existing, created: false };
    }
    const available = payment.amountCents - refunds.reduce((sum, entry) => sum + entry.amountCents, 0);
    if (balance.booking.status === "confirmed" || data.amountCents > available) {
      throw new HttpError(409, "Erstattung passt nicht zum Terminstatus oder erstattbaren Betrag.");
    }
    const [entry] = await tx.insert(appointmentRefunds).values({ ...data, paymentId, actorId: req.identity!.id }).returning();
    return { entry, created: true };
  });
  res.status(result.created ? 201 : 200).json(result.entry);
});

appointmentPaymentsRouter.get(path + "/:paymentId/receipt", allowRoles("owner", "manager"), async (req, res) => {
  const bookingId = uuid(req.params.id);
  const paymentId = uuid(req.params.paymentId);
  const data = await db.transaction(async (tx) => {
    const balance = await appointmentBalance(tx, tenantId(req), bookingId);
    const payment = balance.entries.find(({ id }) => id === paymentId);
    if (!payment) throw new HttpError(404, "Zahlung nicht gefunden.");
    const [location] = await tx.select({ name: locations.name, timezone: locations.timezone }).from(locations)
      .where(eq(locations.id, balance.booking.locationId));
    return { payment, location: location!, refunds: balance.refunds.filter((entry) => entry.paymentId === paymentId) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  const { payment, location, refunds } = data;
  const currency = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  const date = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: location.timezone });
  const lines = [
    "Bookity - Zahlungsnachweis (Entwicklung)",
    location.name,
    "Termin " + bookingId, "Zahlung " + paymentId, date.format(payment.createdAt),
    (payment.kind === "deposit" ? "Anzahlung" : "Restzahlung") + " " + currency.format(payment.amountCents / 100),
    ...(payment.discountCents > 0 ? ["Rabatt " + currency.format(payment.discountCents / 100)] : []),
    payment.method === "cash" ? "Bar erfasst" : payment.method === "external_card" ? "Externe Kartenzahlung erfasst" : "Simulierte Kartenzahlung",
    ...refunds.map((refund) => "Erstattung " + refund.id + " | " + date.format(refund.createdAt) + " | " + currency.format(refund.amountCents / 100)),
    "Interner Zahlungsnachweis - kein Steuerbeleg.",
  ];
  res.set("Cache-Control", "no-store").attachment("bookity-zahlung-" + paymentId + ".txt").type("text/plain").send(lines.join("\r\n"));
});

const retailPath = "/organizations/:organizationId/locations/:locationId/retail-sales";
appointmentPaymentsRouter.use(retailPath, requireAuthentication, requireOrganization, requireSettledBusiness, allowRoles("owner", "manager"));

const saleScope = (locationId: string, organizationId: string) =>
  and(eq(locations.id, locationId), eq(locations.organizationId, organizationId));

appointmentPaymentsRouter.post(retailPath, requireSaasFeature("inventory"), async (req, res) => {
  const locationId = uuid(req.params.locationId);
  const organizationId = tenantId(req);
  const data = input(z.strictObject({
    idempotencyKey: z.uuid(), voucherCode: voucherCodeInput.optional(),
    method: z.enum(["cash", "simulated_card"]),
    items: z.array(z.strictObject({
      productId: z.uuid().optional(),
      description: z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/),
      unitCents: z.number().int().positive().max(10_000_000),
      quantity: z.number().int().positive().max(100),
    })).min(1).max(20),
  }), req.body);
  const subtotal = data.items.reduce((sum, row) => sum + row.unitCents * row.quantity, 0);
  if (subtotal > 2147483647) throw new HttpError(400, "Der Gesamtbetrag ist zu hoch.");
  const result = await db.transaction(async (tx) => {
    const [location] = await tx.select({ id: locations.id }).from(locations).where(saleScope(locationId, organizationId)).for("update");
    if (!location) throw new HttpError(404, "Standort nicht gefunden.");
    const [existing] = await tx.select().from(retailSales).where(and(
      eq(retailSales.locationId, locationId), eq(retailSales.idempotencyKey, data.idempotencyKey),
    ));
    if (existing) {
      if (existing.method !== data.method || existing.voucherCode !== (data.voucherCode ?? null) || existing.items.length !== data.items.length ||
        existing.items.some((row, index) => row.productId !== data.items[index]?.productId ||
          (!row.productId && row.description !== data.items[index]?.description) ||
          row.quantity !== data.items[index]?.quantity || row.unitCents !== data.items[index]?.unitCents)) {
        throw new HttpError(409, "Dieser Verkaufsschl\u00fcssel wurde bereits verwendet.");
      }
      return { created: false, sale: existing };
    }
    const quantities = new Map<string, number>();
    for (const item of data.items) {
      if (item.productId) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
    const products = quantities.size ? await tx.select().from(inventoryProducts).where(and(
      eq(inventoryProducts.locationId, locationId), inArray(inventoryProducts.id, [...quantities.keys()]),
    )).orderBy(inventoryProducts.id).for("update") : [];
    const catalog = new Map(products.map((product) => [product.id, product]));
    const items = data.items.map((item) => {
      if (!item.productId) return item;
      const product = catalog.get(item.productId);
      if (!product || product.archived || product.unitCents !== item.unitCents || product.stock < quantities.get(item.productId)!) {
        throw new HttpError(409, "Preis oder Bestand hat sich geaendert. Bitte pruefe die Artikelauswahl.");
      }
      return { ...item, description: product.name, sku: product.sku };
    });
    const voucher = data.voucherCode ? await redeemVoucher(tx, organizationId, data.voucherCode) : undefined;
    const discountCents = voucher?.discountCents ?? 0;
    const amountCents = subtotal - discountCents;
    if (amountCents <= 0) throw new HttpError(409, "Der Gutschein muss kleiner als der Warenwert sein.");
    const [sale] = await tx.insert(retailSales).values({ ...data, items, discountCents, voucherId: voucher?.id, amountCents, locationId, actorId: req.identity!.id }).returning();
    for (const product of products) {
      const sold = quantities.get(product.id)!;
      const balance = product.stock - sold;
      await tx.update(inventoryProducts).set({ stock: balance }).where(eq(inventoryProducts.id, product.id));
      await tx.insert(inventoryMovements).values({ productId: product.id, actorId: req.identity!.id,
        idempotencyKey: sale!.id, kind: "sale", quantity: -sold, balance, reason: "Verkauf " + sale!.id });
    }
    return { created: true, sale };
  });
  res.set("Cache-Control", "no-store").status(result.created ? 201 : 200).json(result.sale);
});

async function retailBalance(tx: BookingTransaction, locationId: string, organizationId: string, saleId: string, lock = false) {
  const query = tx.select({ sale: retailSales, name: locations.name, timezone: locations.timezone })
    .from(retailSales).innerJoin(locations, eq(locations.id, retailSales.locationId))
    .where(and(saleScope(locationId, organizationId), eq(retailSales.id, saleId)));
  const [row] = await (lock ? query.for("update", { of: retailSales }) : query);
  if (!row) throw new HttpError(404, "Verkauf nicht gefunden.");
  const refunds = await tx.select().from(retailRefunds).where(eq(retailRefunds.saleId, saleId))
    .orderBy(desc(retailRefunds.createdAt), desc(retailRefunds.id));
  return { ...row, refunds, refundableCents: row.sale.amountCents - refunds.reduce((sum, item) => sum + item.amountCents, 0) };
}

const salePath = retailPath + "/:saleId";
appointmentPaymentsRouter.get(salePath, async (req, res) => {
  const { sale, refunds, refundableCents } = await db.transaction(
    (tx) => retailBalance(tx, uuid(req.params.locationId), tenantId(req), uuid(req.params.saleId)),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  res.set("Cache-Control", "no-store").json({ sale, refunds, refundableCents });
});

appointmentPaymentsRouter.post(salePath + "/refunds", async (req, res) => {
  const saleId = uuid(req.params.saleId);
  const data = input(RecordAppointmentRefundBody.extend({ reason: z.string().trim().min(1).max(240) }).strict(), req.body);
  const result = await db.transaction(async (tx) => {
    const balance = await retailBalance(tx, uuid(req.params.locationId), tenantId(req), saleId, true);
    const existing = balance.refunds.find((row) => row.idempotencyKey === data.idempotencyKey);
    if (existing) {
      if (existing.amountCents !== data.amountCents || existing.reason !== data.reason) {
        throw new HttpError(409, "Dieser Erstattungsschl\u00fcssel wurde bereits verwendet.");
      }
      return { entry: existing, created: false };
    }
    if (data.amountCents > balance.refundableCents) throw new HttpError(409, "Erstattung \u00fcberschreitet den verf\u00fcgbaren Betrag.");
    const [entry] = await tx.insert(retailRefunds).values({ ...data, saleId, actorId: req.identity!.id }).returning();
    return { entry, created: true };
  });
  res.set("Cache-Control", "no-store").status(result.created ? 201 : 200).json(result.entry);
});

appointmentPaymentsRouter.get(salePath + "/receipt", async (req, res) => {
  const { sale, name, timezone, refunds, refundableCents } = await db.transaction(
    (tx) => retailBalance(tx, uuid(req.params.locationId), tenantId(req), uuid(req.params.saleId)),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  const currency = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  const date = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
  const lines = ["Bookity - Verkaufsnachweis (Entwicklung)", name, "Verkauf " + sale.id, date.format(sale.createdAt),
    ...sale.items.map((item) => item.description + " | " + item.quantity + " x " + currency.format(item.unitCents / 100)),
    ...(sale.discountCents > 0 ? ["Gutscheinrabatt " + currency.format(sale.discountCents / 100)] : []),
    "Gesamtbetrag " + currency.format(sale.amountCents / 100),
    sale.method === "cash" ? "Bar erfasst" : "Simulierte Kartenzahlung",
    ...refunds.map((refund) => "Erstattung " + refund.id + " | " + date.format(refund.createdAt) + " | " + currency.format(refund.amountCents / 100)),
    "Nach Erstattungen " + currency.format(refundableCents / 100),
    "Interner Zahlungsnachweis - kein Steuerbeleg."];
  res.set("Cache-Control", "no-store").attachment("bookity-verkauf-" + sale.id + ".txt").type("text/plain").send(lines.join("\r\n"));
});

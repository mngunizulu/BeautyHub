import { appointmentPaymentSummaries } from "./appointment-payments";
import { assertCustomerCanBook } from "./customer-booking-blocks";
import { publicLocation } from "../services/marketplace-visibility";
import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, like, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db, ancillaryReceipts, appointmentPayments, auditEvents, bookingReviews, bookingBlocks, bookingEvents, bookingResources, bookingResourceReservations,
  bookingServiceResources, bookingStaffReservations, hiddenBookingStarts, bookingWaitlist, cancellationPolicies, employees, locations, loyaltyAwards, loyaltyPrograms, paymentReferences, posVouchers, reservations, services, users, organizations,
} from "@workspace/db";
import { input, tenantId, uuid } from "../lib/input";
import { HttpError } from "../lib/http-error";
import { customerCardSetupEnabled, noShowAuthorizationVersion, stripeCustomerCardProvider, bookingCardProviderPrefix } from "../services/stripe-customer-card";
import { simulatedPaymentProvider } from "../lib/payments";
import { delegatedLocations, requireStaffPermission } from "./staff-access";
import { requireAccountDomain, allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import { eligibleVoucher, voucherBalance, voucherCodeInput } from "../services/voucher-eligibility";
import { loadPublicBookingBundle } from "../services/booking-bundle";
import { assertLocationAcceptsNewBookings, availability, bookingLocation } from "../services/booking-availability";
import { bookingCalendarFile } from "../services/booking-calendar-file";
import { recordBookingEvent } from "../services/booking-notifications";
import { persistBooking } from "../services/booking-persistence";
import type { BookingTransaction } from "../services/booking-quote";
import { creditCancelledBookingVoucher } from "../services/booking-voucher-credit";
import { estimatedFeeCents, isLateCancellation } from "../services/booking-policy";
import { dateNumber, localClock, minute } from "../services/booking-time";

export const bookingRouter: IRouter = Router();
const slugSchema = z.string().regex(/^[a-z0-9-]{1,100}$/);
const selection = z.array(z.strictObject({ serviceId: z.uuid(), variantId: z.uuid().optional() })).min(1).max(12);
const cartSelection = { items: selection.optional(), bundleId: z.uuid().optional() };
const hasSelection = (data: { items?: unknown; bundleId?: string }) => !!data.items !== !!data.bundleId;
const instant = z.iso.datetime().transform((value) => new Date(value));
const notFound = () => new HttpError(404, "Termin nicht gefunden.");
const conflict = () => new HttpError(409, "Dieser Termin ist nicht mehr verfügbar.", "BOOKING_CONFLICT");
const rescheduleNotice = sql<number>`greatest(${reservations.policyNoticeHours}, coalesce((${reservations.policySnapshot}->>'rescheduleNoticeHours')::int, 0))`;
const view = {
  rescheduleNoticeHours: sql<number>`coalesce((${reservations.policySnapshot}->>'rescheduleNoticeHours')::int, 0)`,
  id: reservations.id, locationId: reservations.locationId, employeeId: reservations.employeeId,
  startsAt: reservations.startsAt, endsAt: reservations.endsAt, status: reservations.status, statusOrigin: reservations.statusOrigin,
  bundleCheckout: reservations.bundleCheckout, items: reservations.items, appointmentNote: reservations.appointmentNote, priceCents: reservations.priceCents, durationMinutes: reservations.durationMinutes,
};
function bookingView(row: typeof reservations.$inferSelect) {
  return { id: row.id, locationId: row.locationId, employeeId: row.employeeId, startsAt: row.startsAt,
    endsAt: row.endsAt, status: row.status, ...(row.bundleCheckout ? { bundleCheckout: row.bundleCheckout } : {}), items: row.items, appointmentNote: row.appointmentNote, rescheduleNoticeHours: row.policySnapshot.rescheduleNoticeHours ?? 0, priceCents: row.priceCents, durationMinutes: row.durationMinutes };
}
function pgCode(error: unknown): string | undefined {
  if (typeof error !== "object" || !error) return undefined;
  return "code" in error && typeof error.code === "string" ? error.code : pgCode("cause" in error ? error.cause : undefined);
}

async function notifyWaitlist(tx: BookingTransaction, locationId: string, startsAt: Date) {
  const [location] = await tx.select({ timezone: locations.timezone }).from(locations).where(eq(locations.id, locationId));
  if (!location) return;
  await tx.update(bookingWaitlist).set({ openedAt: new Date() }).where(and(
    eq(bookingWaitlist.locationId, locationId), eq(bookingWaitlist.date, localClock(location.timezone)(+startsAt).date),
  ));
}

bookingRouter.post("/businesses/:slug/available-dates", async (req, res) => {
  const { bundleId, items, from } = input(z.strictObject({ ...cartSelection, from: z.iso.date() }).refine(hasSelection), req.body);
  const slug = input(slugSchema, req.params.slug);
  const dates = await db.transaction(async (tx) => {
    const location = await bookingLocation(tx, slug);
    const now = new Date();
    const entries = bundleId ? (await loadPublicBookingBundle(tx, slug, bundleId)).items : items!;
    const start = dateNumber(from);
    const dates: { date: string; available: boolean }[] = [];
    for (let offset = 0; offset < 7; offset++) {
      const date = new Date(start + offset * 86400000).toISOString().slice(0, 10);
      const { slots } = await availability(tx, location, entries, date, now, undefined, { firstOnly: true });
      dates.push({ date, available: slots.length > 0 });
    }
    return dates;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json(dates);
});

bookingRouter.post("/businesses/:slug/availability", async (req, res) => {
  const { bundleId, items, date, professionalId } = input(z.strictObject({
    ...cartSelection, date: z.iso.date(), professionalId: z.uuid().optional(),
  }).refine(hasSelection), req.body);
  const slug = input(slugSchema, req.params.slug);
  const result = await db.transaction(async (tx) => {
    const location = await bookingLocation(tx, slug);
    if (professionalId && !location.allowProfessionalChoice) throw new HttpError(400, "Dieses Studio vergibt Teammitglieder automatisch.");
    const bundle = bundleId ? await loadPublicBookingBundle(tx, slug, bundleId) : undefined;
    const { quote, slots } = await availability(tx, location, bundle?.items ?? items!, date, new Date(), undefined, { professionalId });
    const shownSlots = location.allowProfessionalChoice ? slots
      : slots.filter((slot, index) => index === 0 || slots[index - 1]?.startsAt !== slot.startsAt);
    const [policy] = await tx.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, location.organizationId))
      .orderBy(desc(cancellationPolicies.version)).limit(1);
    return {
      quote, slots: shownSlots, cardRequired: location.cardRequired, stripeCustomerCards: customerCardSetupEnabled(),
      ...(bundle ? { bundle: { id: bundle.id, name: bundle.name, priceCents: bundle.priceCents, version: bundle.version } } : {}),
      professionalChoice: { individual: location.allowProfessionalChoice, any: location.allowAnyProfessional }, policy: policy ? {
      version: policy.version, noticeHours: policy.noticeHours, rescheduleNoticeHours: policy.rescheduleNoticeHours, lateFeeType: policy.lateFeeType, lateFeeValue: location.cardRequired === false ? 0 : policy.lateFeeValue,
      noShowFeeType: policy.noShowFeeType, noShowFeeValue: location.cardRequired === false ? 0 : policy.noShowFeeValue, exceptions: policy.exceptions,
    } : null };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json(result);
});

bookingRouter.post("/businesses/:slug/bookings", requireAuthentication, requireAccountDomain("consumer"), async (req, res) => {
  const slug = input(slugSchema, req.params.slug);
  const data = input(z.strictObject({
    items: selection.optional(), employeeId: z.uuid(), autoAssign: z.literal(true).optional(), startsAt: instant, idempotencyKey: z.uuid(),
    policyVersion: z.number().int().positive(), expectedPriceCents: z.number().int().nonnegative(),
    noShowConsent: z.strictObject({ amountCents: z.number().int().positive(), version: z.literal(noShowAuthorizationVersion) }).optional(),
    appointmentNote: z.string().trim().max(500).optional(), paymentMethodId: z.uuid().optional(), acceptPolicy: z.boolean().optional(), expectedEndsAt: instant.optional(), expectedProfessionals: z.array(z.uuid()).min(1).max(12).optional(),
    bundleId: z.uuid().optional(), bundleVersion: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    voucherCode: voucherCodeInput.optional(), expectedDueCents: z.number().int().nonnegative().optional(),
  }).refine((value) => hasSelection(value) && (!value.autoAssign || (!!value.expectedEndsAt && !value.expectedProfessionals)) && (value.bundleId
    ? !!value.bundleVersion && !!value.expectedEndsAt && value.expectedDueCents != null
    : !value.bundleVersion && !value.voucherCode && value.expectedDueCents == null)), req.body);
  const userId = req.identity!.id;
  const key = and(eq(reservations.userId, userId), eq(reservations.idempotencyKey, data.idempotencyKey));
  const requestHash = createHash("sha256").update(JSON.stringify({ slug, ...data })).digest("hex");
  const replay = (row: typeof reservations.$inferSelect) => {
    if (row.requestHash !== requestHash) throw new HttpError(409, "Dieser Buchungsschlüssel wurde bereits verwendet.");
    return bookingView(row);
  };
  try {
    const result = await db.transaction(async (tx) => {
      const [prior] = await tx.select().from(reservations).where(key);
      if (prior) return { created: false, value: replay(prior) };
      const location = await bookingLocation(tx, slug, true);
      const [existing] = await tx.select().from(reservations).where(key);
      if (existing) return { created: false, value: replay(existing) };
      const [activeCustomer] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId),
        eq(users.externalIdentityId, req.identity!.externalIdentityId))).for("key share");
      if (!activeCustomer) throw new HttpError(403, "Dieses Kundenkonto wurde gelöscht.");
      await assertCustomerCanBook(tx, location.organizationId, userId);

      const now = new Date();
      const date = localClock(location.timezone)(+data.startsAt).date;
      const bundle = data.bundleId ? await loadPublicBookingBundle(tx, slug, data.bundleId, true) : undefined;
      if (bundle && bundle.version !== data.bundleVersion) {
        throw new HttpError(409, "Das Leistungspaket wurde geändert. Bitte prüfe das aktuelle Angebot.");
      }
      const { slots, resourceIds } = await availability(tx, location, bundle?.items ?? data.items!, date, now);
      const atTime = slots.filter((candidate) => candidate.startsAt === data.startsAt.toISOString());
      if (data.autoAssign && !location.allowAnyProfessional) throw conflict();
      const slot = data.autoAssign
        ? atTime.find((candidate) => !candidate.mixed &&
          (bundle?.priceCents ?? candidate.quote.priceCents) === data.expectedPriceCents &&
          candidate.endsAt === data.expectedEndsAt?.toISOString())
        : atTime.find((candidate) => candidate.employeeId === data.employeeId);
      if (!slot || (!data.autoAssign && !location.allowProfessionalChoice && atTime[0] !== slot) ||
        (slot.mixed && !data.expectedProfessionals)) throw conflict();
      if (data.expectedProfessionals && (data.expectedProfessionals.length !== slot.quote.items.length ||
        slot.quote.items.some((line, position) => line.employeeId !== data.expectedProfessionals?.[position]))) throw conflict();
      const quote = slot.quote;
      const [policy] = await tx.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, location.organizationId))
        .orderBy(desc(cancellationPolicies.version)).limit(1);
      const priceCents = bundle?.priceCents ?? quote.priceCents;
      if (!policy || policy.version !== data.policyVersion || priceCents !== data.expectedPriceCents ||
        (data.expectedEndsAt && data.expectedEndsAt.toISOString() !== slot.endsAt)) {
        throw new HttpError(409, "Preis, Dauer oder Buchungsbedingungen wurden geändert. Bitte prüfe den aktuellen Stand.");
      }
      const fee = estimatedFeeCents(priceCents, { kind: policy.noShowFeeType, value: policy.noShowFeeValue });
      const lateFee = estimatedFeeCents(priceCents, { kind: policy.lateFeeType, value: policy.lateFeeValue });
      if (location.cardRequired !== false && (lateFee > 0 || fee > 0) && data.acceptPolicy !== true)
        throw new HttpError(400, "Bitte bestätige die angezeigten Stornierungsbedingungen.", "CANCELLATION_TERMS_REQUIRED");
      const stripeCards = customerCardSetupEnabled();
      const cardRequired = location.cardRequired ?? fee > 0;
      if (stripeCards && cardRequired && fee > 0 && data.noShowConsent?.amountCents !== fee) {
        throw new HttpError(412, "Bitte bestätige die angezeigte Ausfallgebühr.", "NO_SHOW_CONSENT_REQUIRED");
      }
      if (data.noShowConsent && (!stripeCards || !cardRequired || !fee)) throw conflict();
      if (!cardRequired && data.paymentMethodId && location.cardRequired === false) throw conflict();
      const [method] = data.paymentMethodId ? await tx.select({ id: paymentReferences.id, scope: paymentReferences.bookingOrganizationId }).from(paymentReferences).where(and(
        eq(paymentReferences.id, data.paymentMethodId), eq(paymentReferences.userId, userId),
        stripeCards ? or(eq(paymentReferences.provider, stripeCustomerCardProvider), and(
          like(paymentReferences.provider, bookingCardProviderPrefix + "%"),
          eq(paymentReferences.bookingOrganizationId, location.organizationId),
          gt(paymentReferences.bookingCardExpiresAt, now),
        )) : eq(paymentReferences.provider, simulatedPaymentProvider),
        stripeCards ? isNotNull(paymentReferences.providerMethodId) : undefined, eq(paymentReferences.status, "active"),
      )).for("update") : [];
      if ((data.paymentMethodId || cardRequired) && !method) {
        throw new HttpError(412, "Dieser Betrieb verlangt eine Test-Zahlungsmethode für die Buchung.");
      }
      let voucherSnapshot: NonNullable<typeof reservations.$inferSelect.bundleCheckout>["voucher"] = null;
      if (bundle && data.voucherCode) {
        const [voucher] = await tx.select({ id: posVouchers.id, isGift: posVouchers.isGift, value: voucherBalance })
          .from(posVouchers).where(eligibleVoucher(tx, location.organizationId, data.voucherCode, userId)).for("update");
        if (!voucher) throw new HttpError(409, "Gutschein nicht verfügbar.", "VOUCHER_UNAVAILABLE");
        const appliedCents = Math.min(priceCents, voucher.value);
        const remainingGiftCents = voucher.isGift ? voucher.value - appliedCents : null;
        voucherSnapshot = { id: voucher.id, appliedCents, remainingGiftCents };
        await tx.update(posVouchers).set({
          remainingCents: remainingGiftCents, redeemedAt: remainingGiftCents ? null : now,
        }).where(eq(posVouchers.id, voucher.id));
      }
      const dueCents = priceCents - (voucherSnapshot?.appliedCents ?? 0);
      if (bundle && dueCents !== data.expectedDueCents) {
        throw new HttpError(409, "Der Gutscheinbetrag wurde geändert. Bitte prüfe den aktuellen Zahlbetrag.");
      }
      const endsAt = new Date(slot.endsAt);
      const bundleCheckout = bundle ? {
        bundleId: bundle.id, bundleName: bundle.name, priceCents, dueCents, voucher: voucherSnapshot,
      } : null;
      const created = await persistBooking(tx, {
        userId, paymentMethodId: method?.id ?? null,
        noShowAuthorization: stripeCards && cardRequired && fee > 0 ? { amountCents: fee, acceptedAt: now.toISOString(), version: noShowAuthorizationVersion } : null,
        locationId: location.id, employeeId: slot.employeeId, idempotencyKey: data.idempotencyKey, requestHash,
        startsAt: data.startsAt, endsAt, items: quote.items, appointmentNote: data.appointmentNote || null, priceCents, bundleCheckout, durationMinutes: quote.durationMinutes,
        policyVersion: policy.version, policyNoticeHours: policy.noticeHours, policySnapshot: location.cardRequired === false ? { ...policy, lateFeeValue: 0, noShowFeeValue: 0 } : policy,
      }, resourceIds);
      if (method?.scope) await tx.update(paymentReferences).set({ status: "consumed" }).where(eq(paymentReferences.id, method.id));
      return { created: true, value: bookingView(created) };
    });
    res.status(result.created ? 201 : 200).json(result.value);
  } catch (error) {
    if (pgCode(error) === "23505") {
      const [prior] = await db.select().from(reservations).where(key);
      if (prior) { res.json(replay(prior)); return; }
    }
    if (pgCode(error) === "23P01") throw conflict();
    throw error;
  }
});

bookingRouter.use("/me/bookings", requireAuthentication, requireAccountDomain("consumer"));
bookingRouter.get("/me/bookings", async (req, res) => {
  const status = input(z.enum(["active", "confirmed", "cancelled", "all"]).default("all"), req.query.status);
  const statusFilter = status === "all" ? undefined : status === "active"
    ? notInArray(reservations.status, ["cancelled"]) : eq(reservations.status, status);
  const upcoming = sql`${reservations.status} = 'confirmed' and ${reservations.startsAt} >= statement_timestamp()`;
  res.json(await db.select({ ...view, effectiveRescheduleNoticeHours: rescheduleNotice, salon: locations.name, slug: locations.slug, timezone: locations.timezone,
    reviewRating: bookingReviews.rating })
    .from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
    .leftJoin(bookingReviews, eq(bookingReviews.bookingId, reservations.id))
    .where(and(eq(reservations.userId, req.identity!.id), statusFilter))
    .orderBy(sql`case when ${upcoming} then 0 else 1 end`,
      sql`case when ${upcoming} then ${reservations.startsAt} end asc`,
      desc(reservations.startsAt), desc(reservations.id)).limit(100));
});

bookingRouter.post("/me/bookings/:id/review", async (req, res) => {
  const id = uuid(req.params.id);
  const data = input(z.strictObject({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(2000),
  }), req.body);
  const review = await db.transaction(async (tx) => {
    const [booking] = await tx.select({ status: reservations.status }).from(reservations)
      .where(and(eq(reservations.id, id), eq(reservations.userId, req.identity!.id))).for("update");
    if (!booking) throw notFound();
    if (booking.status !== "completed") throw new HttpError(409, "Nur abgeschlossene Termine können bewertet werden.");
    const [created] = await tx.insert(bookingReviews).values({ ...data, bookingId: id, published: new Date() })
      .onConflictDoNothing({ target: bookingReviews.bookingId })
      .returning({ rating: bookingReviews.rating });
    if (!created) throw new HttpError(409, "Dieser Termin wurde bereits bewertet.");
    return created;
  });
  res.status(201).json(review);
});

bookingRouter.get("/me/bookings/:id/calendar.ics", async (req, res) => {
  const id = uuid(req.params.id);
  const [result] = await db.select({
    row: reservations, location: locations,
    sequence: sql<number>`(select count(*)::int from ${bookingEvents}
      where ${bookingEvents.bookingId} = ${reservations.id}
      and ${bookingEvents.kind} in ('rescheduled', 'cancelled'))`,
    stamp: sql<string>`coalesce((select max(${bookingEvents.createdAt}) from ${bookingEvents}
      where ${bookingEvents.bookingId} = ${reservations.id}), ${reservations.createdAt})::text`,
  }).from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
    .where(and(eq(reservations.id, id), eq(reservations.userId, req.identity!.id)));
  if (!result) throw notFound();
  const { row, location, stamp, sequence } = result;
  const address = [location.address, location.addressExtra, [location.postalCode, location.city].filter(Boolean).join(" "), location.country]
    .filter(Boolean).join(", ");
  res.type("text/calendar").attachment("bookity-" + id + ".ics").send(bookingCalendarFile({
    id, salon: location.name, address, startsAt: row.startsAt, endsAt: row.endsAt, stamp: new Date(stamp), sequence,
    services: row.items.map((line) => [line.name, line.variantName, line.professionalName].filter(Boolean).join(" - ")),
    cancelled: row.status === "cancelled",
  }));
});

bookingRouter.get("/me/bookings/:id/events", async (req, res) => {
  const id = uuid(req.params.id);
  const [row] = await db.select({ id: reservations.id }).from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.userId, req.identity!.id)));
  if (!row) throw notFound();
  res.json(await db.select({ kind: bookingEvents.kind, createdAt: bookingEvents.createdAt, estimatedFeeCents: bookingEvents.estimatedFeeCents })
    .from(bookingEvents).where(and(eq(bookingEvents.bookingId, id), notInArray(bookingEvents.kind, ["reminder", "follow_up"]))).orderBy(asc(bookingEvents.createdAt)));
});

bookingRouter.post("/me/bookings/:id/cancel", async (req, res) => {
  const id = uuid(req.params.id);
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(reservations)
      .where(and(eq(reservations.id, id), eq(reservations.userId, req.identity!.id))).for("update");
    if (!row) throw notFound();
    if (row.status === "cancelled") return;
    const now = new Date();
    if (row.status !== "confirmed" || +row.startsAt <= +now) throw new HttpError(409, "Dieser Termin kann nicht mehr storniert werden.");
    await tx.update(reservations).set({ status: "cancelled", statusOrigin: "customer" }).where(eq(reservations.id, id));
    await tx.delete(bookingResourceReservations).where(eq(bookingResourceReservations.bookingId, id));
    const policy = row.policySnapshot;
    const estimate = isLateCancellation(row.startsAt, now, row.policyNoticeHours)
      ? estimatedFeeCents(row.priceCents, { kind: policy.lateFeeType, value: policy.lateFeeValue }) : 0;
    const credited = await creditCancelledBookingVoucher(tx, row, estimate);
    await recordBookingEvent(tx, row, "cancelled", estimate, credited);
    const [location] = await tx.select({ organizationId: locations.organizationId }).from(locations)
      .where(eq(locations.id, row.locationId));
    await tx.insert(auditEvents).values({ organizationId: location!.organizationId, actorId: req.identity!.id,
      targetId: id, action: "booking.status.confirmed.cancelled.customer" });
    await notifyWaitlist(tx, row.locationId, row.startsAt);
  });
  res.status(204).end();
});

async function bookingToReschedule(tx: BookingTransaction, bookingId: string, userId: string, now: Date) {
  const [reference] = await tx.select({
    slug: locations.slug, items: reservations.items, startsAt: reservations.startsAt,
    endsAt: reservations.endsAt, employeeId: reservations.employeeId, rescheduleNoticeHours: rescheduleNotice,
  }).from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
    .where(and(eq(reservations.id, bookingId), eq(reservations.userId, userId), eq(reservations.status, "confirmed")));
  if (!reference) throw notFound();
  assertRescheduleNotice(reference.startsAt, reference.rescheduleNoticeHours, now);
  const location = await bookingLocation(tx, reference.slug, false, true);
  await assertCustomerCanBook(tx, location.organizationId, userId);
  const items = reference.items.map(({ serviceId, variantId }) => ({ serviceId, variantId: variantId ?? undefined }));
  return { reference, location, items };
}

async function rescheduleAvailability(tx: BookingTransaction, bookingId: string,
  booking: Awaited<ReturnType<typeof bookingToReschedule>>, date: string, now: Date) {
  const { reference, location, items } = booking;
  const { quote, slots } = await availability(tx, location, items, date, now, bookingId, { fixedLines: reference.items });
  return { quote, slots: slots.filter((slot) => slot.quote.occupiedMinutes * minute === +reference.endsAt - +reference.startsAt
    && !(slot.startsAt === reference.startsAt.toISOString() && slot.employeeId === reference.employeeId)), policy: null };
}

bookingRouter.post("/me/bookings/:id/availability", async (req, res) => {
  const { date } = input(z.strictObject({ date: z.iso.date() }), req.body);
  const id = uuid(req.params.id);
  const result = await db.transaction(async (tx) => {
    const now = new Date();
    const booking = await bookingToReschedule(tx, id, req.identity!.id, now);
    return rescheduleAvailability(tx, id, booking, date, now);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json(result);
});

bookingRouter.post("/me/bookings/:id/available-dates", async (req, res) => {
  const { from } = input(z.strictObject({ from: z.iso.date() }), req.body);
  const id = uuid(req.params.id);
  const result = await db.transaction(async (tx) => {
    const now = new Date();
    const booking = await bookingToReschedule(tx, id, req.identity!.id, now);
    const start = dateNumber(from);
    const dates: { date: string; available: boolean }[] = [];
    for (let offset = 0; offset < 7; offset++) {
      const date = new Date(start + offset * 86400000).toISOString().slice(0, 10);
      const { slots } = await rescheduleAvailability(tx, id, booking, date, now);
      dates.push({ date, available: slots.length > 0 });
    }
    return dates;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json(result);
});

function assertRescheduleNotice(startsAt: Date, hours: number, now: Date) {
  if (+startsAt <= +now || isLateCancellation(startsAt, now, hours)) throw new HttpError(409,
    `Online-Umbuchungen sind bis ${hours} Stunden vor Terminbeginn möglich. Bitte wende dich an das Studio.`, "RESCHEDULE_NOTICE");
}

const moveInput = z.strictObject({ startsAt: instant, employeeId: z.uuid() });

async function moveBooking(scope: SQL, startsAt: Date, employeeId: string, actor?: { organizationId: string; userId: string; expectedStartsAt: Date; expectedEmployeeId: string }) {
  try {
    return await db.transaction(async (tx) => {
      const [reference] = await tx.select({ slug: locations.slug, locationId: locations.id, bookingId: reservations.id }).from(reservations)
        .innerJoin(locations, eq(locations.id, reservations.locationId)).where(scope);
      if (!reference) throw notFound();
      const location = actor
        ? await tenantBookingLocation(tx, reference.locationId, actor.organizationId, true)
        : await bookingLocation(tx, reference.slug, true, true);
      const [row] = await tx.select().from(reservations).where(eq(reservations.id, reference.bookingId)).for("update");
      if (!row) throw notFound();
      const now = new Date();
      if (row.status !== "confirmed" || +row.startsAt <= +now) throw conflict();
      if (!actor && row.userId) {
        assertRescheduleNotice(row.startsAt, Math.max(row.policyNoticeHours, row.policySnapshot.rescheduleNoticeHours ?? 0), now);
        await assertCustomerCanBook(tx, location.organizationId, row.userId);
      }
      if (+row.startsAt === +startsAt && row.employeeId === employeeId) return bookingView(row);
      if (actor && (+row.startsAt !== +actor.expectedStartsAt || row.employeeId !== actor.expectedEmployeeId)) {
        throw new HttpError(409, "Der Termin wurde zwischenzeitlich geändert. Bitte lade den Kalender neu.");
      }
      const items = row.items.map(({ serviceId, variantId }) => ({ serviceId, variantId: variantId ?? undefined }));
      const date = localClock(location.timezone)(+startsAt).date;
      const { slots, resourceIds } = await availability(tx, location, items, date, now, row.id,
        { internalMode: actor ? "manual" : undefined, fixedLines: row.items });
      const slot = slots.find((candidate) => candidate.employeeId === employeeId && candidate.startsAt === startsAt.toISOString());
      if (!slot || slot.quote.occupiedMinutes * minute !== +row.endsAt - +row.startsAt) throw conflict();
      const endsAt = new Date(slot.endsAt);
      await tx.delete(bookingResourceReservations).where(eq(bookingResourceReservations.bookingId, row.id));
      if (resourceIds.length) await tx.insert(bookingResourceReservations).values(resourceIds.map((resourceId) => ({ bookingId: row.id, resourceId, startsAt, endsAt })));
      const itemsSnapshot = slot.quote.items;
      const [updated] = await tx.update(reservations).set({ startsAt, endsAt, employeeId, items: itemsSnapshot }).where(eq(reservations.id, row.id)).returning();
      await recordBookingEvent(tx, updated!, "rescheduled");
      await notifyWaitlist(tx, row.locationId, row.startsAt);
      if (actor) await tx.insert(auditEvents).values({ organizationId: actor.organizationId, actorId: actor.userId,
        action: "booking.rescheduled_in_calendar", targetId: row.id });
      return bookingView(updated!);
    });
  } catch (error) {
    if (pgCode(error) === "23P01") throw conflict();
    throw error;
  }
}

bookingRouter.post("/me/bookings/:id/reschedule", requireAccountDomain("consumer"), async (req, res) => {
  const id = uuid(req.params.id);
  const { startsAt, employeeId } = input(moveInput, req.body);
  const owner = and(eq(reservations.id, id), eq(reservations.userId, req.identity!.id));
  res.json(await moveBooking(owner!, startsAt, employeeId));
});

bookingRouter.post("/businesses/:slug/waitlist", requireAuthentication, requireAccountDomain("consumer"), async (req, res) => {
  const slug = input(slugSchema, req.params.slug);
  const { date } = input(z.strictObject({ date: z.iso.date() }), req.body);
  await db.transaction(async (tx) => {
    const location = await bookingLocation(tx, slug, true);
    const today = dateNumber(localClock(location.timezone)(Date.now()).date);
    if (dateNumber(date) < today || dateNumber(date) > today + location.advanceBookingDays * 86400000) throw new HttpError(400, "Datum liegt außerhalb des Buchungszeitraums.");
    await assertCustomerCanBook(tx, location.organizationId, req.identity!.id);
    await tx.insert(bookingWaitlist).values({ locationId: location.id, userId: req.identity!.id, date }).onConflictDoNothing();
  });
  res.status(204).end();
});

bookingRouter.use("/me/booking-waitlist", requireAuthentication, requireAccountDomain("consumer"));
bookingRouter.get("/me/booking-waitlist", async (req, res) => {
  res.json(await db.select({ locationId: locations.id, salon: locations.name, slug: locations.slug,
    date: bookingWaitlist.date, openedAt: bookingWaitlist.openedAt })
    .from(bookingWaitlist).innerJoin(locations, eq(locations.id, bookingWaitlist.locationId))
    .where(and(eq(bookingWaitlist.userId, req.identity!.id), publicLocation))
    .orderBy(desc(bookingWaitlist.createdAt)).limit(100));
});

bookingRouter.delete("/me/booking-waitlist/:locationId/:date", async (req, res) => {
  await db.delete(bookingWaitlist).where(and(eq(bookingWaitlist.userId, req.identity!.id),
    eq(bookingWaitlist.locationId, uuid(req.params.locationId)), eq(bookingWaitlist.date, input(z.iso.date(), req.params.date))));
  res.status(204).end();
});

const noShowFeeCents = sql<number | null>`case when ${reservations.source} = 'online' then
  case when ${reservations.policySnapshot}->>'noShowFeeType' = 'fixed'
    then (${reservations.policySnapshot}->>'noShowFeeValue')::int
    else round(${reservations.priceCents}::numeric * (${reservations.policySnapshot}->>'noShowFeeValue')::int / 100)::int end
  else null end`;
const calendar = "/organizations/:organizationId/booking-calendar" as const;
bookingRouter.use(calendar, requireAuthentication, requireOrganization);
bookingRouter.get(calendar, async (req, res) => {
  const permitted = await delegatedLocations(req, ["appointments.status", "payments.record"]);
  const { from, to } = input(z.strictObject({ from: instant, to: instant }), req.query);
  if (+from >= +to || +to - +from > 93 * 86400000) throw new HttpError(400, "Ungültiger Kalenderzeitraum.");
  const data = await db.transaction(async (tx) => {
    const bookings = await tx.select({ ...view, noShowFeeCents, salon: locations.name, employeeName: employees.displayName, customerName: sql<string>`coalesce(${reservations.guestName}, ${users.displayName})`, source: reservations.source, timezone: locations.timezone })
      .from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
      .innerJoin(employees, eq(employees.id, reservations.employeeId))
      .leftJoin(users, eq(users.id, reservations.userId))
      .where(and(eq(locations.organizationId, tenantId(req)), lt(reservations.startsAt, to), gt(reservations.endsAt, from),
        permitted ? inArray(reservations.locationId, permitted) : undefined))
      .orderBy(asc(reservations.startsAt));
    return appointmentPaymentSummaries(tx, bookings);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(permitted ? data.map((booking) => ({ ...booking, appointmentNote: null })) : data);
});

bookingRouter.get(`${calendar}/upcoming`, allowRoles("owner", "manager"), async (req, res) => {
  const scope = and(eq(locations.organizationId, tenantId(req)), eq(reservations.status, "confirmed"),
    gt(reservations.endsAt, new Date()));
  const data = await db.transaction(async (tx) => {
    const [totals] = await tx.select({
      count: sql<number>`count(*)::int`,
      expectedCents: sql<number>`coalesce(sum(${reservations.priceCents}), 0)`.mapWith(Number),
    }).from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id)).where(scope);
    const appointments = await tx.select({ ...view, source: reservations.source, noShowFeeCents, salon: locations.name, employeeName: employees.displayName,
      customerName: sql<string>`coalesce(${reservations.guestName}, ${users.displayName}, '')`, timezone: locations.timezone })
      .from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id))
      .innerJoin(employees, eq(reservations.employeeId, employees.id)).leftJoin(users, eq(users.id, reservations.userId))
      .where(scope).orderBy(asc(reservations.startsAt), asc(reservations.id)).limit(50);
    return { ...totals!, appointments: await appointmentPaymentSummaries(tx, appointments) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(data);
});

const internalSelection = { locationId: z.uuid(), items: selection };
const internalMode = z.enum(["manual", "walk_in"]);

async function tenantBookingLocation(tx: BookingTransaction, locationId: string, organizationId: string, lock = false) {
  const query = tx.select().from(locations).where(and(eq(locations.id, locationId), eq(locations.organizationId, organizationId)));
  const [location] = await (lock ? query.for("update") : query);
  if (!location) throw new HttpError(404, "Standort nicht gefunden.");
  return location;
}

bookingRouter.post(`${calendar}/availability`, allowRoles("owner", "manager"), async (req, res) => {
  const { locationId, items, date, source } = input(z.strictObject({ ...internalSelection, date: z.iso.date(), source: internalMode }), req.body);
  const result = await db.transaction(async (tx) => {
    const location = await tenantBookingLocation(tx, locationId, tenantId(req));
    const now = new Date();
    assertLocationAcceptsNewBookings(location, now);
    if (source === "walk_in" && date !== localClock(location.timezone)(+now).date) {
      throw new HttpError(400, "Laufkundschaft kann nur für heute eingetragen werden.");
    }
    const { quote, slots } = await availability(tx, location, items, date, now, undefined, { internalMode: source });
    return { quote, slots, policy: null };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(result);
});

bookingRouter.post(calendar, allowRoles("owner", "manager"), async (req, res) => {
  const data = input(z.strictObject({
    ...internalSelection, employeeId: z.uuid(), startsAt: instant, idempotencyKey: z.uuid(),
    guestName: z.string().trim().min(1).max(100), source: internalMode,
  }), req.body);
  const organizationId = tenantId(req);
  const requestHash = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  try {
    const result = await db.transaction(async (tx) => {
      const location = await tenantBookingLocation(tx, data.locationId, organizationId, true);
      const [prior] = await tx.select().from(reservations).where(and(
        eq(reservations.locationId, location.id), eq(reservations.idempotencyKey, data.idempotencyKey), isNull(reservations.userId),
      ));
      if (prior) {
        if (prior.requestHash !== requestHash) throw new HttpError(409, "Dieser Buchungsschlüssel wurde bereits verwendet.");
        return { created: false, booking: prior };
      }
      const now = new Date();
      assertLocationAcceptsNewBookings(location, now);
      const clock = localClock(location.timezone);
      const date = clock(+data.startsAt).date;
      if (data.source === "walk_in" && date !== clock(+now).date) throw new HttpError(400, "Laufkundschaft kann nur für heute eingetragen werden.");
      const { slots, resourceIds } = await availability(tx, location, data.items, date, now, undefined, { internalMode: data.source });
      const slot = slots.find((candidate) => candidate.employeeId === data.employeeId && candidate.startsAt === data.startsAt.toISOString());
      if (!slot) throw conflict();
      const quote = slot.quote;
      const [policy] = await tx.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, organizationId))
        .orderBy(desc(cancellationPolicies.version)).limit(1);
      if (!policy) throw new HttpError(409, "Für diesen Betrieb fehlen die Buchungsbedingungen.");
      const booking = await persistBooking(tx, {
        locationId: location.id, employeeId: data.employeeId, guestName: data.guestName, source: data.source,
        idempotencyKey: data.idempotencyKey, requestHash, startsAt: data.startsAt, endsAt: new Date(slot.endsAt),
        items: quote.items, priceCents: quote.priceCents, durationMinutes: quote.durationMinutes,
        policyVersion: policy.version, policyNoticeHours: policy.noticeHours, policySnapshot: policy,
      }, resourceIds);
      await tx.insert(auditEvents).values({ organizationId, actorId: req.identity!.id, action: "booking.created_in_calendar", targetId: booking.id });
      return { created: true, booking };
    });
    res.status(result.created ? 201 : 200).json(bookingView(result.booking));
  } catch (error) {
    if (pgCode(error) === "23P01") throw conflict();
    throw error;
  }
});

bookingRouter.post(`${calendar}/:id/availability`, allowRoles("owner", "manager"), async (req, res) => {
  const id = uuid(req.params.id);
  const organizationId = tenantId(req);
  const { date } = input(z.strictObject({ date: z.iso.date() }), req.body);
  const result = await db.transaction(async (tx) => {
    const [row] = await tx.select({ booking: reservations }).from(reservations)
      .innerJoin(locations, eq(locations.id, reservations.locationId))
      .where(and(eq(reservations.id, id), eq(locations.organizationId, organizationId)));
    if (!row) throw notFound();
    const booking = row.booking;
    const now = new Date();
    if (booking.status !== "confirmed" || +booking.startsAt <= +now) throw conflict();
    const location = await tenantBookingLocation(tx, booking.locationId, organizationId);
    const items = booking.items.map(({ serviceId, variantId }) => ({ serviceId, variantId: variantId ?? undefined }));
    const { slots } = await availability(tx, location, items, date, now, id, { internalMode: "manual", fixedLines: booking.items });
    return { slots: slots.filter((slot) => slot.quote.occupiedMinutes * minute === +booking.endsAt - +booking.startsAt) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(result);
});

bookingRouter.post(`${calendar}/:id/reschedule`, allowRoles("owner", "manager"), async (req, res) => {
  const id = uuid(req.params.id);
  const organizationId = tenantId(req);
  const { startsAt, employeeId, expectedStartsAt, expectedEmployeeId } = input(moveInput.extend({
    expectedStartsAt: instant, expectedEmployeeId: z.uuid(),
  }), req.body);
  const scope = and(eq(reservations.id, id), eq(locations.organizationId, organizationId));
  res.json(await moveBooking(scope!, startsAt, employeeId, {
    organizationId, userId: req.identity!.id, expectedStartsAt, expectedEmployeeId,
  }));
});

bookingRouter.post(`${calendar}/:id/status`, async (req, res) => {
  const id = uuid(req.params.id);
  const { status, correctNoShow } = input(z.strictObject({
    status: z.enum(["cancelled", "completed", "no_show"]), correctNoShow: z.literal(true).optional(),
  }).refine((value) => !value.correctNoShow || value.status === "completed"), req.body);
  const organizationId = tenantId(req);
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ booking: reservations }).from(reservations)
      .innerJoin(locations, eq(locations.id, reservations.locationId))
      .where(and(eq(reservations.id, id), eq(locations.organizationId, organizationId))).for("update", { of: reservations });
    if (!row) throw notFound();
    await requireStaffPermission(req, "appointments.status", row.booking.locationId, tx);
    if (correctNoShow && req.organizationRole !== "owner") throw new HttpError(403, "Nur Inhaber dürfen ein erfasstes Nichterscheinen korrigieren.");
    if (row.booking.status === status) return;
    const threshold = status === "completed" ? row.booking.endsAt : row.booking.startsAt;
    const correction = correctNoShow && row.booking.status === "no_show";
    if (correctNoShow && !correction) {
      throw new HttpError(403, "Nur Inhaber dürfen ein erfasstes Nichterscheinen korrigieren.");
    }
    if ((!correction && row.booking.status !== "confirmed") || (status !== "cancelled" && +threshold > Date.now())) throw conflict();
    if (correction) {
      const [payment] = await tx.select({ id: appointmentPayments.id }).from(appointmentPayments)
        .where(eq(appointmentPayments.bookingId, id)).limit(1);
      const [fee] = await tx.select({ id: ancillaryReceipts.id }).from(ancillaryReceipts).where(eq(ancillaryReceipts.bookingId, id));
      if (payment || fee || row.booking.bundleCheckout?.voucher) {
        throw new HttpError(409, "Zu diesem Termin ist bereits eine Zahlung oder ein Gutschein verbucht. Die Korrektur erfordert eine Abrechnungsprüfung.");
      }
    }
    await tx.update(reservations).set({ status, statusOrigin: "business" }).where(eq(reservations.id, id));
    await tx.insert(auditEvents).values({ organizationId, actorId: req.identity!.id, targetId: id,
      action: `booking.status.${row.booking.status}.${status}.business` });
    await tx.delete(bookingResourceReservations).where(eq(bookingResourceReservations.bookingId, id));
    const policy = row.booking.policySnapshot;
    const estimate = status === "no_show" && row.booking.source === "online" ? estimatedFeeCents(row.booking.priceCents, { kind: policy.noShowFeeType, value: policy.noShowFeeValue }) : null;
    const credited = status === "cancelled" ? await creditCancelledBookingVoucher(tx, row.booking, 0) : 0;
    await recordBookingEvent(tx, row.booking, status, estimate, credited);
    if (estimate && row.booking.paymentMethodId && process.env.BEAUTYHUB_SIMULATE_NO_SHOW_CHARGES === "1") {
      const [method] = await tx.select({ id: paymentReferences.id }).from(paymentReferences).where(and(
        eq(paymentReferences.id, row.booking.paymentMethodId), eq(paymentReferences.provider, simulatedPaymentProvider),
        eq(paymentReferences.status, "active"),
      ));
      if (method) {
        await tx.insert(bookingEvents).values({ bookingId: id, kind: "no_show_charge_simulated", estimatedFeeCents: estimate });
      }
    }
    if (status !== "completed") await notifyWaitlist(tx, row.booking.locationId, row.booking.startsAt);
    if (status === "completed" && row.booking.userId) {
      const [program] = await tx.select({ points: loyaltyPrograms.pointsPerVisit }).from(loyaltyPrograms)
        .where(eq(loyaltyPrograms.organizationId, organizationId));
      if (program?.points) {
        await tx.insert(loyaltyAwards).values({ bookingId: id, userId: row.booking.userId, organizationId, points: program.points });
      }
    }
  });
  res.status(204).end();
});

bookingRouter.get(`${calendar}/waitlist`, allowRoles("owner", "manager"), async (req, res) => {
  res.json(await db.select({ locationId: bookingWaitlist.locationId, date: bookingWaitlist.date, salon: locations.name, createdAt: bookingWaitlist.createdAt })
    .from(bookingWaitlist).innerJoin(locations, eq(locations.id, bookingWaitlist.locationId))
    .where(eq(locations.organizationId, tenantId(req))).orderBy(desc(bookingWaitlist.createdAt)).limit(100));
});

const settings = "/organizations/:organizationId/locations/:locationId/booking-settings" as const;
bookingRouter.use(settings, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));
const modePath = "/organizations/:organizationId/online-scheduling-mode" as const;
bookingRouter.use(modePath, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));

bookingRouter.get(modePath, async (req, res) => {
  const [mode] = await db.select({ strict: organizations.strictOnlineScheduling }).from(organizations)
    .where(eq(organizations.id, tenantId(req)));
  if (!mode) throw new HttpError(404, "Betrieb nicht gefunden.");
  res.set("Cache-Control", "no-store").json(mode);
});

bookingRouter.put(modePath, async (req, res) => {
  const { strict, expectedStrict } = input(z.strictObject({ strict: z.boolean(), expectedStrict: z.boolean() }), req.body);
  const organizationId = tenantId(req);
  await db.transaction(async (tx) => {
    const [mode] = await tx.select({ strict: organizations.strictOnlineScheduling }).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (!mode) throw new HttpError(404, "Betrieb nicht gefunden.");
    if (mode.strict === strict) return;
    if (mode.strict !== expectedStrict) throw new HttpError(409, "Die Terminvergabe wurde zwischenzeitlich geändert.");
    await tx.update(organizations).set({ strictOnlineScheduling: strict }).where(eq(organizations.id, organizationId));
    await tx.insert(auditEvents).values({ organizationId, actorId: req.identity!.id,
      targetId: organizationId, action: strict ? "booking.online_scheduling_strict" : "booking.online_scheduling_flexible" });
  });
  res.json({ strict });
});

const slotItem = z.strictObject({ serviceId: z.uuid(), variantId: z.uuid().optional() });
const slotsPath = `${settings}/online-slots`;
async function slotLocation(tx: BookingTransaction, locationId: string, organizationId: string, serviceId: string, lock = false) {
  const query = tx.select().from(locations)
    .where(and(eq(locations.id, locationId), eq(locations.organizationId, organizationId)));
  const [location] = await (lock ? query.for("update") : query);
  if (!location) throw new HttpError(404, "Standort nicht gefunden.");
  const [service] = await tx.select({ id: services.id }).from(services)
    .where(and(eq(services.id, serviceId), eq(services.locationId, locationId), eq(services.published, true),
      eq(services.onlineBooking, true), eq(services.archived, false)));
  if (!service) throw new HttpError(404, "Leistung ist an diesem Standort nicht online buchbar.");
  return location;
}

bookingRouter.post(slotsPath, async (req, res) => {
  const { item, date } = input(z.strictObject({ item: slotItem, date: z.iso.date() }), req.body);
  const locationId = uuid(req.params.locationId);
  const result = await db.transaction(async (tx) => {
    const location = await slotLocation(tx, locationId, tenantId(req), item.serviceId);
    const { slots, emptyReason } = await availability(tx, location, [item], date, new Date(), undefined, { ignoreHiddenStarts: true });
    if (!slots.length) return { starts: [], emptyReason };
    const [first] = slots;
    const last = slots.at(-1)!;
    const existing = await tx.select({ startsAt: hiddenBookingStarts.startsAt }).from(hiddenBookingStarts)
      .where(and(eq(hiddenBookingStarts.locationId, locationId), eq(hiddenBookingStarts.serviceId, item.serviceId),
        sql`${hiddenBookingStarts.startsAt} between ${new Date(first!.startsAt).toISOString()} and ${new Date(last.startsAt).toISOString()}`));
    const hidden = new Set(existing.map(({ startsAt }) => startsAt.toISOString()));
    const choices = new Map<string, Set<string>>();
    for (const { startsAt, endsAt } of slots) {
      const ends = choices.get(startsAt) ?? new Set<string>();
      ends.add(endsAt);
      choices.set(startsAt, ends);
    }
    return { starts: [...choices].map(([startsAt, ends]) => ({ startsAt, endsAt: [...ends].sort(), enabled: !hidden.has(startsAt) })), emptyReason: null };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json(result);
});

bookingRouter.put(slotsPath, async (req, res) => {
  const { item, startsAt, enabled } = input(z.strictObject({ item: slotItem, startsAt: instant, enabled: z.boolean() }), req.body);
  const locationId = uuid(req.params.locationId);
  await db.transaction(async (tx) => {
    const location = await slotLocation(tx, locationId, tenantId(req), item.serviceId, true);
    const scope = { locationId, serviceId: item.serviceId, startsAt };
    if (enabled) {
      await tx.delete(hiddenBookingStarts).where(and(eq(hiddenBookingStarts.locationId, locationId),
        eq(hiddenBookingStarts.serviceId, item.serviceId), eq(hiddenBookingStarts.startsAt, startsAt)));
      return;
    }
    const date = localClock(location.timezone)(+startsAt).date;
    const { slots } = await availability(tx, location, [item], date, new Date(), undefined, { ignoreHiddenStarts: true });
    if (!slots.some((slot) => slot.startsAt === startsAt.toISOString())) throw conflict();
    await tx.insert(hiddenBookingStarts).values(scope).onConflictDoNothing();
  });
  res.status(204).end();
});

bookingRouter.get(settings, async (req, res) => {
  const locationId = uuid(req.params.locationId);
  const [location] = await db.select({ id: locations.id }).from(locations)
    .where(and(eq(locations.id, locationId), eq(locations.organizationId, tenantId(req))));
  if (!location) throw new HttpError(404, "Standort nicht gefunden.");
  const [blocks, resources] = await Promise.all([
    db.select().from(bookingBlocks).where(eq(bookingBlocks.locationId, locationId)).orderBy(asc(bookingBlocks.startsAt)),
    db.select().from(bookingResources).where(eq(bookingResources.locationId, locationId)).orderBy(asc(bookingResources.name)),
  ]);
  const assignments = resources.length ? await db.select().from(bookingServiceResources)
    .where(inArray(bookingServiceResources.resourceId, resources.map(({ id }) => id))) : [];
  res.json({ blocks, resources: resources.map((resource) => ({
    ...resource, serviceIds: assignments.filter(({ resourceId }) => resourceId === resource.id).map(({ serviceId }) => serviceId),
  })) });
});

bookingRouter.post(`${settings}/blocks`, async (req, res) => {
  const data = input(z.strictObject({
    employeeId: z.uuid().optional(), startsAt: instant, endsAt: instant, reason: z.string().trim().min(1).max(160),
  }), req.body);
  const locationId = uuid(req.params.locationId);
  if (+data.startsAt >= +data.endsAt) throw new HttpError(400, "Ungültiger Sperrzeitraum.");
  const block = await db.transaction(async (tx) => {
    const [location] = await tx.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, tenantId(req)))).for("update");
    if (!location) throw new HttpError(404, "Standort nicht gefunden.");
    if (data.employeeId) {
      const [employee] = await tx.select({ id: employees.id }).from(employees)
        .where(and(eq(employees.id, data.employeeId), eq(employees.locationId, locationId), eq(employees.organizationId, tenantId(req))));
      if (!employee) throw new HttpError(404, "Teammitglied nicht gefunden.");
    }
    const [busy] = await tx.select({ id: reservations.id }).from(bookingStaffReservations)
      .innerJoin(reservations, eq(reservations.id, bookingStaffReservations.bookingId)).where(and(
        eq(reservations.locationId, locationId),
        lt(bookingStaffReservations.startsAt, data.endsAt), gt(bookingStaffReservations.endsAt, data.startsAt),
        data.employeeId ? eq(bookingStaffReservations.employeeId, data.employeeId) : undefined,
      )).limit(1);
    if (busy) throw new HttpError(409, "Im Sperrzeitraum besteht bereits ein Termin.");
    const [created] = await tx.insert(bookingBlocks).values({ ...data, locationId }).returning();
    return created;
  });
  res.status(201).json(block);
});

bookingRouter.delete(`${settings}/blocks/:id`, async (req, res) => {
  const locationId = uuid(req.params.locationId);
  const [deleted] = await db.delete(bookingBlocks).where(and(eq(bookingBlocks.id, uuid(req.params.id)),
    eq(bookingBlocks.locationId, locationId), eq(bookingBlocks.locationId, db.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, tenantId(req))))))).returning({ id: bookingBlocks.id });
  if (!deleted) throw new HttpError(404, "Sperrzeit nicht gefunden.");
  res.status(204).end();
});

bookingRouter.post(`${settings}/resources`, async (req, res) => {
  const { name, serviceIds } = input(z.strictObject({ name: z.string().trim().min(1).max(100), serviceIds: z.array(z.uuid()).min(1).max(100) }), req.body);
  const locationId = uuid(req.params.locationId);
  const ids = [...new Set(serviceIds)];
  const resource = await db.transaction(async (tx) => {
    const [location] = await tx.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, tenantId(req)))).for("update");
    if (!location) throw new HttpError(404, "Standort nicht gefunden.");
    const owned = await tx.select({ id: services.id }).from(services).where(and(eq(services.locationId, locationId), inArray(services.id, ids)));
    if (owned.length !== ids.length) throw new HttpError(404, "Leistung nicht gefunden.");
    const active = await tx.select({ items: reservations.items }).from(reservations).where(and(
      eq(reservations.locationId, locationId), eq(reservations.status, "confirmed"), gt(reservations.endsAt, new Date()),
    ));
    if (active.some(({ items }) => items.some(({ serviceId }) => ids.includes(serviceId)))) {
      throw new HttpError(409, "Für mindestens eine dieser Leistungen bestehen bereits Termine.");
    }
    const [created] = await tx.insert(bookingResources).values({ name, locationId }).returning();
    await tx.insert(bookingServiceResources).values(ids.map((serviceId) => ({ resourceId: created!.id, serviceId })));
    return created;
  });
  res.status(201).json(resource);
});

bookingRouter.delete(`${settings}/resources/:id`, async (req, res) => {
  const id = uuid(req.params.id);
  const locationId = uuid(req.params.locationId);
  await db.transaction(async (tx) => {
    const [location] = await tx.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, tenantId(req)))).for("update");
    if (!location) throw new HttpError(404, "Standort nicht gefunden.");
    const [used] = await tx.select({ id: bookingResourceReservations.bookingId }).from(bookingResourceReservations)
      .where(eq(bookingResourceReservations.resourceId, id)).limit(1);
    const [resource] = await tx.select({ id: bookingResources.id }).from(bookingResources)
      .where(and(eq(bookingResources.id, id), eq(bookingResources.locationId, locationId)));
    if (!resource) throw new HttpError(404, "Ressource nicht gefunden.");
    if (used) throw new HttpError(409, "Ressource ist für bestehende Termine reserviert.");
    await tx.delete(bookingResources).where(eq(bookingResources.id, id));
  });
  res.status(204).end();
});

import { getAuth } from "@clerk/express";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import type { Request } from "express";
import { z } from "zod/v4";
import { bookingResourceReservations, businessApplicationPayments, businessApplications, businessClosureAppointments, businessClosures, db, erasureFeedback,
  crmCustomers, employees, galleryPhotos, locations, memberships, organizations, reservations } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { requireAuthentication } from "../middlewares/authentication";
import { eraseConsumer } from "../services/account-erasure";
import { recordBookingEvent } from "../services/booking-notifications";
import { creditCancelledBookingVoucher } from "../services/booking-voucher-credit";

export const erasureRouter = Router();
export const erasureOpsRouter = Router();
const confirmation = z.object({ confirmed: z.literal(true), reason: z.string().trim().max(500).default("") });

function requireFreshIdentity(req: Request) {
  if (!getAuth(req)?.has({ reverification: "strict" })) {
    throw new HttpError(403, "Bitte melde dich erneut an und bestätige den Vorgang direkt danach.", "FRESH_SIGN_IN_REQUIRED");
  }
}

erasureRouter.post("/me/self-erasure", requireAuthentication, async (req, res) => {
  const { reason } = input(confirmation, req.body);
  requireFreshIdentity(req);
  await eraseConsumer(req.identity!, reason);
  res.status(204).end();
});

const businessPath = "/organizations/:organizationId/closure";
async function owner(req: Request) {
  const organizationId = uuid(req.params.organizationId);
  const [member] = await db.select({ id: memberships.id }).from(memberships).where(and(
    eq(memberships.organizationId, organizationId), eq(memberships.userId, req.identity!.id),
    eq(memberships.role, "owner"), eq(memberships.status, "active")));
  if (!member || req.identity!.accountDomain === "consumer") throw new HttpError(403, "Nur Betriebsinhaber haben hier Zugriff.");
  return organizationId;
}
erasureRouter.get(businessPath, requireAuthentication, async (req, res) => {
  const organizationId = await owner(req);
  const [closure] = await db.select({ requestedAt: businessClosures.requestedAt }).from(businessClosures)
    .where(eq(businessClosures.organizationId, organizationId));
  res.json(closure ?? null);
});
erasureRouter.post(businessPath, requireAuthentication, async (req, res) => {
  const organizationId = await owner(req);
  const { reason } = input(confirmation, req.body);
  requireFreshIdentity(req);
  await db.transaction(async (tx) => {
    const [business] = await tx.select().from(organizations).where(eq(organizations.id, organizationId)).for("update");
    await tx.insert(businessClosures).values({ organizationId, reason, requestedBy: req.identity!.id }).onConflictDoNothing();
    const stoppedAt = business?.suspendedAt ?? new Date();
    await tx.update(businessApplicationPayments).set({ renewalStoppedAt: stoppedAt }).where(inArray(
      businessApplicationPayments.applicationId, tx.select({ id: businessApplications.id }).from(businessApplications)
        .where(eq(businessApplications.organizationId, organizationId))));
    await tx.update(organizations).set({ suspendedAt: stoppedAt })
      .where(eq(organizations.id, organizationId));
  });
  res.status(204).end();
});

const cases = "/ops/business-closures";
const feedback = "/ops/erasure-feedback";
erasureOpsRouter.use([cases, feedback], (_req, res, next) => {
  if (!res.locals.platformStaff?.isOwner) throw new HttpError(403, "Nur Plattform-Owner haben hier Zugriff.");
  next();
});
erasureOpsRouter.get(cases, async (req, res) => {
  const after = req.query.after === undefined ? undefined : uuid(req.query.after);
  const finalized = req.query.finalized === "true";
  const rows = await db.select({ id: organizations.id, name: organizations.name, requestedAt: businessClosures.requestedAt,
    reason: businessClosures.reason, finalizedAt: businessClosures.finalizedAt, finalizedBy: businessClosures.finalizedBy }).from(businessClosures)
    .innerJoin(organizations, eq(organizations.id, businessClosures.organizationId))
    .where(and(finalized ? sql`${businessClosures.finalizedAt} is not null` : isNull(businessClosures.finalizedAt), after ? gt(organizations.id, after) : undefined))
    .orderBy(asc(organizations.id)).limit(51);
  res.json({ rows: rows.slice(0, 50), next: rows.length > 50 ? rows[49]!.id : null });
});
erasureOpsRouter.get(cases + "/:id/appointments", async (req, res) => {
  const id = uuid(req.params.id);
  const rows = await db.select({ id: reservations.id, startsAt: reservations.startsAt, endsAt: reservations.endsAt,
    location: locations.name, priceCents: reservations.priceCents }).from(reservations)
    .innerJoin(locations, eq(reservations.locationId, locations.id))
    .innerJoin(businessClosures, eq(businessClosures.organizationId, locations.organizationId))
    .where(and(eq(locations.organizationId, id), isNull(businessClosures.finalizedAt), eq(reservations.status, "confirmed")))
    .orderBy(asc(reservations.startsAt), asc(reservations.id)).limit(100);
  const history = await db.select().from(businessClosureAppointments).where(eq(businessClosureAppointments.organizationId, id))
    .orderBy(desc(businessClosureAppointments.createdAt)).limit(100);
  res.json({ rows, history });
});
async function openCase(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string) {
  const [row] = await tx.select().from(businessClosures).where(eq(businessClosures.organizationId, id)).for("update");
  if (!row || row.finalizedAt) throw new HttpError(409, "Für diesen Betrieb ist kein offener Stilllegungsfall vorhanden.");
}
erasureOpsRouter.post(cases + "/:id/appointments/:bookingId", async (req, res) => {
  const id = uuid(req.params.id);
  const bookingId = uuid(req.params.bookingId);
  const { action } = input(z.object({ action: z.enum(["cancelled", "completed"]) }), req.body);
  await db.transaction(async (tx) => {
    await openCase(tx, id);
    const [row] = await tx.select({ booking: reservations }).from(reservations)
      .innerJoin(locations, eq(reservations.locationId, locations.id))
      .where(and(eq(locations.organizationId, id), eq(reservations.id, bookingId))).for("update", { of: reservations });
    if (!row || row.booking.status !== "confirmed") throw new HttpError(409, "Dieser Termin ist nicht mehr offen.");
    if (action === "completed" && row.booking.endsAt > new Date()) throw new HttpError(409, "Der Termin liegt noch in der Zukunft.");
    await tx.update(reservations).set({ status: action, statusOrigin: "business" }).where(eq(reservations.id, bookingId));
    await tx.delete(bookingResourceReservations).where(eq(bookingResourceReservations.bookingId, bookingId));
    const credited = action === "cancelled" ? await creditCancelledBookingVoucher(tx, row.booking, 0) : 0;
    await recordBookingEvent(tx, row.booking, action, null, credited);
    await tx.insert(businessClosureAppointments).values({ organizationId: id, bookingId, action, actorId: res.locals.platformStaff.id });
  });
  res.status(204).end();
});
erasureOpsRouter.post(cases + "/:id/finalize", async (req, res) => {
  const id = uuid(req.params.id);
  input(z.object({ obligationsSettled: z.literal(true) }), req.body);
  requireFreshIdentity(req);
  await db.transaction(async (tx) => {
    await openCase(tx, id);
    const [pending] = await tx.select({ id: reservations.id }).from(reservations)
      .innerJoin(locations, eq(reservations.locationId, locations.id))
      .where(and(eq(locations.organizationId, id), eq(reservations.status, "confirmed"))).limit(1);
    if (pending) throw new HttpError(409, "Bitte wickle zuerst alle offenen Termine einzeln ab.");
    await tx.update(memberships).set({ status: "removed" }).where(eq(memberships.organizationId, id));
    await tx.update(locations).set({ published: false, name: "Geschlossener Standort", description: "", city: "",
      district: "", address: "", postalCode: "", street: "", houseNumber: "", addressExtra: "", latitude: null,
      longitude: null, coordinateQuality: null, coverPhotoId: null, publicGalleryPhotoIds: [], imageKey: "",
    }).where(eq(locations.organizationId, id));
    await tx.delete(galleryPhotos).where(inArray(galleryPhotos.locationId,
      tx.select({ id: locations.id }).from(locations).where(eq(locations.organizationId, id))));
    await tx.delete(crmCustomers).where(eq(crmCustomers.organizationId, id));
    await tx.update(employees).set({ userId: null, displayName: "Ehemalige Fachkraft", publicName: "", professionalTitle: "",
      professionalPhotoUrl: "", email: "", phone: "", active: false }).where(eq(employees.organizationId, id));
    await tx.update(organizations).set({ name: "Geschlossener Betrieb", description: "", contactEmail: "",
      phone: "", website: "", socialUrl: "", logoUrl: "" }).where(eq(organizations.id, id));
    await tx.update(businessClosures).set({ finalizedAt: new Date(), finalizedBy: res.locals.platformStaff.id, reason: "" })
      .where(eq(businessClosures.organizationId, id));
  });
  res.status(204).end();
});
function csvCell(value: string) {
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
erasureOpsRouter.get(feedback, async (_req, res) => {
  const reasons = await db.select({ reason: erasureFeedback.reason }).from(erasureFeedback).orderBy(asc(erasureFeedback.createdAt));
  res.attachment("bookity-loeschfeedback.csv").type("text/csv").send("\ufeffGrund\r\n" + reasons.map(({ reason }) => csvCell(reason)).join("\r\n"));
});
erasureOpsRouter.post(feedback + "/clear", async (req, res) => {
  input(z.object({ confirmed: z.literal(true) }), req.body);
  requireFreshIdentity(req);
  await db.delete(erasureFeedback);
  res.status(204).end();
});

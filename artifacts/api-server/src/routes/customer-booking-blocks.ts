import { Router, type IRouter } from "express";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { auditEvents, customerBookingBlocks, db, locations, organizations, reservations, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import type { BookingTransaction } from "../services/booking-quote";

export const customerBookingBlocksRouter: IRouter = Router();
const path = "/organizations/:organizationId/customer-booking-blocks";
const scope = (organizationId: string, userId: string) => and(
  eq(customerBookingBlocks.organizationId, organizationId), eq(customerBookingBlocks.userId, userId),
);

export async function assertCustomerCanBook(tx: BookingTransaction, organizationId: string, userId: string) {
  const [block] = await tx.select({ userId: customerBookingBlocks.userId }).from(customerBookingBlocks)
    .where(scope(organizationId, userId));
  if (block) throw new HttpError(403, "Für dieses Konto ist bei diesem Betrieb keine Online-Buchung möglich.", "CUSTOMER_BOOKING_BLOCKED");
}

function listBlocks(organizationId?: string) {
  return db.select({
    userId: users.id, name: users.displayName, email: users.email,
    organizationId: organizations.id, organizationName: organizations.name,
    reason: customerBookingBlocks.reason, createdAt: customerBookingBlocks.createdAt,
  }).from(customerBookingBlocks)
    .innerJoin(users, eq(users.id, customerBookingBlocks.userId))
    .innerJoin(organizations, eq(organizations.id, customerBookingBlocks.organizationId))
    .where(organizationId ? eq(customerBookingBlocks.organizationId, organizationId) : undefined)
    .orderBy(asc(organizations.name), asc(users.displayName));
}

customerBookingBlocksRouter.use(path, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));
customerBookingBlocksRouter.get(path, async (req, res) => {
  const organizationId = tenantId(req);
  const [blocks, customers] = await Promise.all([
    listBlocks(organizationId),
    db.selectDistinct({ id: users.id, name: users.displayName, email: users.email }).from(reservations)
      .innerJoin(users, eq(users.id, reservations.userId))
      .innerJoin(locations, eq(locations.id, reservations.locationId))
      .where(eq(locations.organizationId, organizationId)).orderBy(asc(users.displayName)),
  ]);
  res.json({ blocks, customers });
});

customerBookingBlocksRouter.get(path + "/:userId/stats", async (req, res) => {
  const userId = uuid(req.params.userId);
  const [stats] = await db.select({ bookings: count(),
    cancellations: count(sql`case when ${reservations.status} = 'cancelled' and ${reservations.statusOrigin} = 'customer' then 1 end`),
    noShows: count(sql`case when ${reservations.status} = 'no_show' then 1 end`),
  }).from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id))
    .where(and(eq(reservations.userId, userId), eq(locations.organizationId, tenantId(req))));
  if (!stats?.bookings) throw new HttpError(404, "Kundenkonto für diesen Betrieb nicht gefunden.");
  res.set("Cache-Control", "no-store").json(stats);
});

customerBookingBlocksRouter.put(path + "/:userId", async (req, res) => {
  const organizationId = tenantId(req);
  const userId = uuid(req.params.userId);
  const { reason } = input(z.strictObject({ reason: z.string().trim().min(1).max(1000) }), req.body);
  await db.transaction(async (tx) => {
    await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).for("update");
    const [booking] = await tx.select({ id: reservations.id }).from(reservations)
      .innerJoin(locations, eq(locations.id, reservations.locationId))
      .where(and(eq(locations.organizationId, organizationId), eq(reservations.userId, userId))).limit(1);
    if (!booking) throw new HttpError(404, "Kundenkonto für diesen Betrieb nicht gefunden.");
    const [created] = await tx.insert(customerBookingBlocks).values({ organizationId, userId, reason })
      .onConflictDoNothing().returning({ userId: customerBookingBlocks.userId });
    if (created) await tx.insert(auditEvents).values({
      organizationId, actorId: req.identity!.id, action: "customer.booking_blocked", targetId: userId,
    });
  });
  res.status(204).end();
});

customerBookingBlocksRouter.delete(path + "/:userId", async (req, res) => {
  const organizationId = tenantId(req);
  const userId = uuid(req.params.userId);
  await db.transaction(async (tx) => {
    await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).for("update");
    const [removed] = await tx.delete(customerBookingBlocks).where(scope(organizationId, userId))
      .returning({ userId: customerBookingBlocks.userId });
    if (removed) await tx.insert(auditEvents).values({
      organizationId, actorId: req.identity!.id, action: "customer.booking_unblocked", targetId: userId,
    });
  });
  res.status(204).end();
});

// Mounted after foundation's platform authorization.
customerBookingBlocksRouter.get("/admin/customer-booking-blocks", async (_req, res) => {
  res.json(await listBlocks());
});

import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { ancillaryReceipts, auditEvents, bookingEvents, db, locations, posVouchers, reservations } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId } from "../lib/input";
import { allowRoles, requireAuthentication, requireOrganization, requireSettledBusiness } from "../middlewares/authentication";

export const ancillaryRevenueRouter: IRouter = Router();
const path = "/organizations/:organizationId/ancillary-receipts";
const settlement = { amountCents: z.number().int().positive().max(10000000),
  method: z.enum(["cash", "external_card", "bank_transfer"]) };

ancillaryRevenueRouter.post(path, requireAuthentication, requireOrganization, requireSettledBusiness,
  allowRoles("owner", "manager"), async (req, res) => {
    const data = input(z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("gift"), voucherId: z.uuid(), locationId: z.uuid(), ...settlement }),
      z.strictObject({ kind: z.literal("no_show"), bookingId: z.uuid(), ...settlement }),
    ]), req.body);
    const organizationId = tenantId(req);
    const result = await db.transaction(async (tx) => {
      let locationId: string;
      let limit: number | null;
      if (data.kind === "gift") {
        const [voucher] = await tx.select({ amount: posVouchers.discountCents }).from(posVouchers)
          .where(and(eq(posVouchers.id, data.voucherId), eq(posVouchers.organizationId, organizationId), eq(posVouchers.isGift, true)))
          .for("update");
        const [location] = await tx.select({ id: locations.id }).from(locations)
          .where(and(eq(locations.id, data.locationId), eq(locations.organizationId, organizationId))).for("key share");
        if (!voucher || !location) throw new HttpError(404, "Geschenkgutschein oder Standort nicht gefunden.");
        locationId = location.id;
        limit = voucher.amount;
      } else {
        const [booking] = await tx.select({ locationId: reservations.locationId, status: reservations.status })
          .from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id))
          .where(and(eq(reservations.id, data.bookingId), eq(locations.organizationId, organizationId)))
          .for("update", { of: reservations });
        if (!booking) throw new HttpError(404, "Termin nicht gefunden.");
        if (booking.status !== "no_show") throw new HttpError(409, "Der Termin ist nicht als Nichterscheinen erfasst.");
        const [event] = await tx.select({ estimate: bookingEvents.estimatedFeeCents }).from(bookingEvents)
          .where(and(eq(bookingEvents.bookingId, data.bookingId), eq(bookingEvents.kind, "no_show")))
          .orderBy(desc(bookingEvents.createdAt), desc(bookingEvents.id)).limit(1);
        locationId = booking.locationId;
        limit = event?.estimate ?? null;
      }

      const source = data.kind === "gift" ? { voucherId: data.voucherId } : { bookingId: data.bookingId };
      const [old] = await tx.select().from(ancillaryReceipts).where(data.kind === "gift"
        ? eq(ancillaryReceipts.voucherId, data.voucherId) : eq(ancillaryReceipts.bookingId, data.bookingId));
      if (old) {
        if (old.locationId !== locationId || old.amountCents !== data.amountCents || old.method !== data.method) {
          throw new HttpError(409, "Zu diesem Vorgang ist bereits ein anderer Zahlungseingang erfasst.");
        }
        return { receipt: old, created: false };
      }
      if (!limit || data.amountCents > limit) throw new HttpError(409, "Der Betrag übersteigt den verfügbaren Gutschein- oder Gebührenwert.");
      const actorId = req.identity!.id;
      const [receipt] = await tx.insert(ancillaryReceipts).values({ ...source, locationId, actorId,
        amountCents: data.amountCents, method: data.method }).returning();
      await tx.insert(auditEvents).values({ organizationId, actorId, action: "revenue." + data.kind + ".recorded", targetId: receipt!.id });
      return { receipt, created: true };
    });
    res.status(result.created ? 201 : 200).json(result.receipt);
  });

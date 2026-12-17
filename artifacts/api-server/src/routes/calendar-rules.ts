import { Router } from "express";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { auditEvents, db, locationOpeningRules as rules, locations, openingHours, reservations } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import type { BookingTransaction } from "../services/booking-quote";

const path = "/organizations/:organizationId/locations/:locationId/calendar-rules";
const dates = z.object({ fromDate: z.iso.date(), throughDate: z.iso.date() });
const validRange = ({ fromDate, throughDate }: z.infer<typeof dates>) =>
  throughDate >= fromDate && Date.parse(throughDate) - Date.parse(fromDate) <= 365 * 86400000;
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const draft = z.discriminatedUnion("kind", [
  dates.extend({ kind: z.literal("closed") }).strict(),
  dates.extend({ kind: z.literal("special"), opens: time, closes: time }).strict(),
]).refine(validRange, "Der Zeitraum darf höchstens 366 Tage umfassen.")
  .refine((value) => value.kind === "closed" || value.opens < value.closes, "Beginn muss vor Ende liegen.");

export const calendarRulesRouter = Router();
calendarRulesRouter.use(path, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));

async function locationFor(tx: BookingTransaction | typeof db, organizationId: string, id: string, lock = false) {
  const query = tx.select().from(locations).where(and(eq(locations.organizationId, organizationId), eq(locations.id, id)));
  const [location] = await (lock ? query.for("update") : query);
  if (!location) throw new HttpError(404, "Standort nicht gefunden.");
  return location;
}

const overlapping = (id: string, { fromDate, throughDate }: z.infer<typeof dates>) =>
  and(eq(rules.locationId, id), lte(rules.fromDate, throughDate), gte(rules.throughDate, fromDate));

async function preview(tx: BookingTransaction | typeof db, location: typeof locations.$inferSelect, rule: z.infer<typeof draft>) {
  if (rule.kind === "special") {
    const [existing] = await tx.select({ id: rules.id }).from(rules)
      .where(and(overlapping(location.id, rule), eq(rules.kind, "special"))).limit(1);
    if (existing) throw new HttpError(409, "In diesem Zeitraum gibt es bereits Sonderöffnungszeiten.");
  }
  const start = sql`(${reservations.startsAt} AT TIME ZONE ${location.timezone})`;
  const end = sql`(${reservations.endsAt} AT TIME ZONE ${location.timezone})`;
  const affected = await tx.select({ id: reservations.id, startsAt: reservations.startsAt, endsAt: reservations.endsAt,
    total: sql<number>`count(*) over ()`.mapWith(Number) }).from(reservations)
    .where(and(eq(reservations.locationId, location.id), eq(reservations.status, "confirmed"),
      sql`${reservations.startsAt} < ((${rule.throughDate}::date + 1)::timestamp AT TIME ZONE ${location.timezone})`,
      sql`${reservations.endsAt} > (${rule.fromDate}::date::timestamp AT TIME ZONE ${location.timezone})`,
      rule.kind === "special" ? sql`(${start}::date != ${end}::date OR ${start}::time < ${rule.opens}::time OR ${end}::time > ${rule.closes}::time)` : undefined))
    .orderBy(asc(reservations.startsAt)).limit(10);
  return { affectedCount: affected[0]?.total ?? 0, appointments: affected.map(({ id, startsAt, endsAt }) => ({ id, startsAt, endsAt })) };
}

calendarRulesRouter.get(path, async (req, res) => {
  const location = await locationFor(db, tenantId(req), uuid(req.params.locationId));
  const range = input(dates.refine(validRange), req.query);
  const [entries, hours] = await Promise.all([
    db.select().from(rules).where(overlapping(location.id, range)).orderBy(asc(rules.fromDate), asc(rules.id)),
    db.select({ weekday: openingHours.weekday, opens: openingHours.opens, closes: openingHours.closes })
      .from(openingHours).where(eq(openingHours.locationId, location.id)),
  ]);
  res.json({ rules: entries, hours });
});

calendarRulesRouter.post(path + "/preview", async (req, res) => {
  const location = await locationFor(db, tenantId(req), uuid(req.params.locationId));
  res.json(await preview(db, location, input(draft, req.body)));
});

calendarRulesRouter.post(path, async (req, res) => {
  const { rule, expectedAffectedCount } = input(z.strictObject({ rule: draft, expectedAffectedCount: z.number().int().nonnegative() }), req.body);
  const created = await db.transaction(async (tx) => {
    const location = await locationFor(tx, tenantId(req), uuid(req.params.locationId), true);
    const impact = await preview(tx, location, rule);
    if (impact.affectedCount !== expectedAffectedCount) throw new HttpError(409, "Die betroffenen Termine haben sich geändert. Bitte prüfe die Vorschau erneut.");
    const [record] = await tx.insert(rules).values({ ...rule, locationId: location.id }).returning();
    await tx.insert(auditEvents).values({ organizationId: location.organizationId, actorId: req.identity!.id,
      action: "calendar.opening_rule.added", targetId: record!.id });
    return { rule: record, ...impact };
  });
  res.status(201).json(created);
});

calendarRulesRouter.delete(path + "/:ruleId", async (req, res) => {
  await db.transaction(async (tx) => {
    const location = await locationFor(tx, tenantId(req), uuid(req.params.locationId), true);
    const [removed] = await tx.delete(rules).where(and(eq(rules.locationId, location.id), eq(rules.id, uuid(req.params.ruleId))))
      .returning({ id: rules.id });
    if (removed) await tx.insert(auditEvents).values({ organizationId: location.organizationId, actorId: req.identity!.id,
      action: "calendar.opening_rule.removed", targetId: removed.id });
  });
  res.status(204).end();
});

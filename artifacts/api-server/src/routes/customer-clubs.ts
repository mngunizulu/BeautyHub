import { randomUUID } from "node:crypto";
import { and, asc, eq, exists, isNull, lte, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { auditEvents, customerClubMemberships as memberships, customerClubs as clubs, clubPassPayments, customerPublicProfiles,
  db, locations, organizations, reservations, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAccountDomain, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import type { BookingTransaction } from "../services/booking-quote";

const business = "/organizations/:organizationId/customer-clubs";
const mine = "/me/clubs";
const expired = lte(memberships.expiresAt, sql`now()`);
const shownState = sql<string>`case when ${memberships.state} = 'active' and ${expired} then 'expired' else ${memberships.state} end`;
const notFound = () => new HttpError(404, "Club oder Mitgliedschaft nicht gefunden.");
const pageInput = z.strictObject({ offset: z.coerce.number().int().min(0).max(10000).default(0) });

export const customerClubsRouter = Router();
customerClubsRouter.use(business, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));
customerClubsRouter.use(mine, requireAuthentication, requireAccountDomain("consumer"));

customerClubsRouter.get(business, async (req, res) => {
  const orgId = tenantId(req);
  res.json(await db.select().from(clubs).where(eq(clubs.organizationId, orgId)).orderBy(asc(clubs.name), asc(clubs.id)));
});

customerClubsRouter.post(business, async (req, res) => {
  const orgId = tenantId(req);
  const fields = input(z.strictObject({
    name: z.string().trim().min(2).max(80), description: z.string().trim().max(500),
    motif: z.number().int().min(0).max(9).optional(),
    badgeLabel: z.string().trim().max(60).nullable(), durationDays: z.number().int().min(1).max(3650).nullable(),
  }), req.body);
  const club = await db.transaction(async (tx) => {
    await lockBusiness(tx, orgId);
    const [existing] = await tx.select({ total: sql<number>`count(*)::int` }).from(clubs).where(eq(clubs.organizationId, orgId));
    if (existing && existing.total >= 25) throw new HttpError(409, "Für diesen Betrieb sind bereits 25 Clubs eingerichtet.");
    const [row] = await tx.insert(clubs).values({ ...fields, badgeLabel: fields.badgeLabel || null, organizationId: orgId })
      .onConflictDoNothing().returning();
    if (!row) throw new HttpError(409, "In diesem Betrieb gibt es bereits einen Club mit diesem Namen.");
    await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id,
      targetId: row.id, action: "customer.club.created" });
    return row;
  });
  res.status(201).json(club);
});

customerClubsRouter.get(business + "/:clubId/members", async (req, res) => {
  const orgId = tenantId(req), clubId = uuid(req.params.clubId);
  const { offset } = input(pageInput, req.query);
  const rows = await db.select({ id: users.id, name: users.displayName, state: shownState })
    .from(memberships).innerJoin(clubs, eq(clubs.id, memberships.clubId)).innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(clubs.id, clubId), eq(clubs.organizationId, orgId)))
    .orderBy(asc(users.displayName), asc(users.id)).limit(21).offset(offset);
  res.json({ rows: rows.slice(0, 20), hasMore: rows.length > 20 });
});

async function lockBusiness(tx: BookingTransaction, orgId: string) {
  const [business] = await tx.select({ id: organizations.id }).from(organizations)
    .where(and(eq(organizations.id, orgId), isNull(organizations.suspendedAt))).for("update");
  if (!business) throw notFound();
}
async function clearBadgeGrant(tx: BookingTransaction, userId: string, clubId: string) {
  await tx.update(customerPublicProfiles).set({ badges: sql`coalesce((
    select jsonb_agg(grant_item) from jsonb_array_elements(${customerPublicProfiles.badges}) as grant_item
    where grant_item->>'clubId' is distinct from ${clubId}
  ), '[]'::jsonb)` }).where(eq(customerPublicProfiles.userId, userId));
}

customerClubsRouter.put(business + "/:clubId/members/:userId", async (req, res) => {
  const orgId = tenantId(req), clubId = uuid(req.params.clubId), userId = uuid(req.params.userId);
  const { action } = input(z.strictObject({ action: z.enum(["invite", "end"]) }), req.body);
  await db.transaction(async (tx) => {
    await lockBusiness(tx, orgId);
    const [club] = await tx.select().from(clubs).where(and(eq(clubs.id, clubId), eq(clubs.organizationId, orgId)));
    if (!club) throw notFound();
    const [customer] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId),
      sql`${users.externalIdentityId} not like 'erased:%'`, sql`${users.accountDomain} is distinct from 'business'`,
      exists(tx.select({ id: reservations.id }).from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id))
        .where(and(eq(locations.organizationId, orgId), eq(reservations.userId, users.id)))))).for("update");
    if (!customer) throw new HttpError(404, "Kundenkonto für diesen Betrieb nicht gefunden.");
    const scope = and(eq(memberships.clubId, clubId), eq(memberships.userId, userId));
    const [current] = await tx.select({ state: shownState, invitationId: memberships.invitationId, passOffer: memberships.passOffer }).from(memberships).where(scope).for("update");
    if (action === "invite") {
      if (current?.state === "invited" || current?.state === "active") return;
      if (current) await clearBadgeGrant(tx, userId, clubId);
      const fields = { state: "invited" as const, expiresAt: null, updatedAt: new Date(), invitationId: randomUUID(), passOffer: club.passOffer };
      await tx.insert(memberships).values({ clubId, userId, ...fields })
        .onConflictDoUpdate({ target: [memberships.clubId, memberships.userId], set: fields });
    } else {
      if (current?.state !== "invited" && current?.state !== "active") return;
      if (current.passOffer) await assertNoClubPassContract(tx, current.invitationId);
      await tx.update(memberships).set({ state: "ended", updatedAt: new Date() }).where(scope);
      await clearBadgeGrant(tx, userId, clubId);
    }
    await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id,
      targetId: clubId + "/" + userId, action: action === "invite" ? "customer.club.invited" : "customer.club.ended" });
  });
  res.status(204).end();
});

customerClubsRouter.get(mine, async (req, res) => {
  const { offset } = input(pageInput, req.query);
  const rows = await db.select({
    id: clubs.id, name: clubs.name, description: clubs.description, badgeLabel: clubs.badgeLabel, durationDays: clubs.durationDays,
    businessName: organizations.name, state: shownState, expiresAt: memberships.expiresAt,
    passOffer: memberships.passOffer, paymentState: clubPassPayments.state, receiptId: clubPassPayments.id,
  }).from(memberships).innerJoin(clubs, eq(clubs.id, memberships.clubId))
    .innerJoin(organizations, eq(organizations.id, clubs.organizationId))
    .leftJoin(clubPassPayments, eq(clubPassPayments.invitationId, memberships.invitationId))
    .where(and(eq(memberships.userId, req.identity!.id), isNull(organizations.suspendedAt),
      or(eq(memberships.state, "invited"), and(eq(memberships.state, "active"), or(isNull(memberships.expiresAt), sql`${memberships.expiresAt} > now()`)))))
    .orderBy(asc(clubs.name), asc(clubs.id)).limit(21).offset(offset);
  res.json({ rows: rows.slice(0, 20), hasMore: rows.length > 20 });
});

customerClubsRouter.put(mine + "/:clubId", async (req, res) => {
  const clubId = uuid(req.params.clubId), userId = req.identity!.id;
  const { action } = input(z.strictObject({ action: z.enum(["accept", "leave"]) }), req.body);
  await db.transaction(async (tx) => {
    const [club] = await tx.select().from(clubs).where(eq(clubs.id, clubId));
    if (!club) throw notFound();
    await lockBusiness(tx, club.organizationId);
    const [active] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.externalIdentityId, req.identity!.externalIdentityId))).for("update");
    if (!active) throw notFound();
    const scope = and(eq(memberships.clubId, clubId), eq(memberships.userId, userId));
    const [current] = await tx.select({ state: shownState, invitationId: memberships.invitationId, passOffer: memberships.passOffer }).from(memberships).where(scope).for("update");
    if (!current) throw notFound();
    if (current.passOffer && current.state === "invited" && action === "accept")
      throw new HttpError(409, "Für diesen Club-Pass ist eine bestätigte Kartenzahlung erforderlich.");
    if (current.passOffer && action === "leave") await assertNoClubPassContract(tx, current.invitationId);
    const to = action === "accept" ? "active" : "left";
    if (current.state === to) return;
    if (action === "accept" ? current.state !== "invited" : !["active", "invited"].includes(current.state))
      throw new HttpError(409, "Diese Clubaktion ist nicht mehr verfügbar.");
    await tx.update(memberships).set({
      state: to, updatedAt: new Date(),
      expiresAt: action === "accept" && club.durationDays ? new Date(Date.now() + club.durationDays * 86400000) : null,
    }).where(scope);
    if (action === "leave") await clearBadgeGrant(tx, userId, clubId);
    await tx.insert(auditEvents).values({ organizationId: club.organizationId, actorId: userId, targetId: clubId + "/" + userId,
      action: action === "accept" ? "customer.club.accepted" : "customer.club.left" });
  });
  res.status(204).end();
});

async function assertNoClubPassContract(tx: BookingTransaction, invitationId: string) {
  const [payment] = await tx.select({ state: clubPassPayments.state }).from(clubPassPayments)
    .where(eq(clubPassPayments.invitationId, invitationId));
  if (payment && payment.state !== "expired") {
    throw new HttpError(409, "Für diesen Club-Pass besteht ein Zahlungsvorgang. Bitte nutze den Zahlungsstatus oder kontaktiere den Betrieb.");
  }
}

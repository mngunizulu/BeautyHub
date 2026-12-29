import { completed, listCustomerBadges, sharedCustomerBadges, windowStart } from "../services/customer-badges";
import { and, asc, count, eq, exists, gte, ilike, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { auditEvents, customerBadgeRules, customerVipBadges, db, locations, organizations, reservations, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import { allowRoles, requireAccountDomain, requireAuthentication, requireOrganization } from "../middlewares/authentication";

const ruleInput = z.strictObject({
  enabled: z.boolean(), visits: z.number().int().min(1).max(100), months: z.number().int().min(1).max(60), motif: z.number().int().min(0).max(9).optional(),
});
const defaultRule = { enabled: false, visits: 5, months: 12, motif: 0 };
const path = "/organizations/:organizationId/customer-badges";
const eligibleCustomer = and(
  sql`${users.accountDomain} is distinct from 'business'`,
  sql`${users.externalIdentityId} not like 'erased:%'`,
);
export const customerBadgesRouter = Router();
customerBadgesRouter.use(path, requireAuthentication, requireOrganization, allowRoles("owner", "manager"));

customerBadgesRouter.get(path, async (req, res) => {
  const orgId = tenantId(req);
  const { search, offset } = input(z.strictObject({
    search: z.string().trim().max(100).default(""),
    offset: z.coerce.number().int().min(0).max(10000).default(0),
  }), req.query);
  const [[rule], rows] = await Promise.all([
    db.select({ enabled: customerBadgeRules.enabled, visits: customerBadgeRules.visits, months: customerBadgeRules.months, motif: customerBadgeRules.motif })
      .from(customerBadgeRules).where(eq(customerBadgeRules.organizationId, orgId)),
    db.select({ id: users.id, name: users.displayName, email: users.email, vip: sql<boolean>`exists (
      select 1 from ${customerVipBadges}
      where ${customerVipBadges.organizationId} = ${orgId} and ${customerVipBadges.userId} = ${users.id}
    )` }).from(users).where(and(eligibleCustomer, search ? ilike(users.displayName, "%" + search + "%") : undefined,
      exists(db.select({ id: reservations.id }).from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id))
        .where(and(eq(reservations.userId, users.id), eq(locations.organizationId, orgId))))))
      .orderBy(asc(users.displayName), asc(users.id)).limit(21).offset(offset),
  ]);
  const page = rows.slice(0, 20);
  const shared = await db.transaction((tx) => sharedCustomerBadges(page.map(({ id }) => id), tx),
    { isolationLevel: "repeatable read", accessMode: "read only" });
  res.set("Cache-Control", "no-store").json({ rule: rule ?? defaultRule,
    customers: page.map((row) => ({ ...row, sharedBadges: shared.get(row.id) ?? [] })), hasMore: rows.length > 20 });
});

customerBadgesRouter.post(path + "/preview", async (req, res) => {
  const orgId = tenantId(req);
  const proposed = input(ruleInput, req.body);
  const preview = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(customerBadgeRules).where(eq(customerBadgeRules.organizationId, orgId));
    const current = existing ?? defaultRule;
    const before = current.enabled
      ? sql<boolean>`count(*) filter (where ${reservations.endsAt} >= ${windowStart(current.months)}) >= ${current.visits}`
      : sql<boolean>`false`;
    const after = proposed.enabled
      ? sql<boolean>`count(*) filter (where ${reservations.endsAt} >= ${windowStart(proposed.months)}) >= ${proposed.visits}`
      : sql<boolean>`false`;
    const customers = tx.select({ before: before.as("before_rule"), after: after.as("after_rule") })
      .from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
      .innerJoin(users, eq(users.id, reservations.userId))
      .where(and(eq(locations.organizationId, orgId), completed, eligibleCustomer,
        gte(reservations.endsAt, windowStart(Math.max(current.months, proposed.months)))))
      .groupBy(reservations.userId).as("badge_eligibility");
    const [result] = await tx.select({
      current: count(sql`case when ${customers.before} then 1 end`),
      proposed: count(sql`case when ${customers.after} then 1 end`),
      added: count(sql`case when ${customers.after} and not ${customers.before} then 1 end`),
      removed: count(sql`case when ${customers.before} and not ${customers.after} then 1 end`),
    }).from(customers);
    return result;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(preview);
});

customerBadgesRouter.put(path + "/rule", async (req, res) => {
  const orgId = tenantId(req);
  const rule = input(ruleInput, req.body);
  await db.transaction(async (tx) => {
    const [org] = await tx.select({ id: organizations.id }).from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.suspendedAt))).for("update");
    if (!org) throw new HttpError(409, "Dieser Betrieb ist derzeit gesperrt.");
    const [prior] = await tx.select().from(customerBadgeRules).where(eq(customerBadgeRules.organizationId, orgId));
    const motif = rule.motif ?? prior?.motif ?? defaultRule.motif;
    if (prior?.enabled === rule.enabled && prior.visits === rule.visits && prior.months === rule.months && prior.motif === motif) return;
    await tx.insert(customerBadgeRules).values({ organizationId: orgId, ...rule, motif })
      .onConflictDoUpdate({ target: customerBadgeRules.organizationId, set: { ...rule, motif } });
    await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id,
      targetId: orgId, action: `customer.badge.rule.${rule.enabled ? "enabled" : "disabled"}.${rule.visits}.${rule.months}` });
  });
  res.status(204).end();
});

customerBadgesRouter.put(path + "/vip/:userId", async (req, res) => {
  const orgId = tenantId(req);
  const userId = uuid(req.params.userId);
  const { enabled, motif } = input(z.strictObject({ enabled: z.boolean(), motif: z.number().int().min(0).max(9).optional() }), req.body);
  await db.transaction(async (tx) => {
    const [org] = await tx.select({ id: organizations.id }).from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.suspendedAt))).for("update");
    if (!org) throw new HttpError(409, "Dieser Betrieb ist derzeit gesperrt.");
    const [customer] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eligibleCustomer,
      exists(tx.select({ id: reservations.id }).from(reservations).innerJoin(locations, eq(reservations.locationId, locations.id))
        .where(and(eq(locations.organizationId, orgId), eq(reservations.userId, users.id)))))).for("share");
    if (!customer) throw new HttpError(404, "Kundenkonto für diesen Betrieb nicht gefunden.");
    const changed = enabled
      ? await tx.insert(customerVipBadges).values({ organizationId: orgId, userId, motif }).onConflictDoNothing().returning()
      : await tx.delete(customerVipBadges).where(and(eq(customerVipBadges.organizationId, orgId),
        eq(customerVipBadges.userId, userId))).returning();
    if (changed.length) await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id,
      targetId: userId, action: enabled ? "customer.badge.vip_granted" : "customer.badge.vip_revoked" });
  });
  res.status(204).end();
});

customerBadgesRouter.get("/me/badges", requireAuthentication, requireAccountDomain("consumer"), async (req, res) => {
  const userId = req.identity!.id;
  res.json(await listCustomerBadges(userId));
});

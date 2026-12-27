import { businessClosures } from "@workspace/db";
import { Router, type IRouter } from "express";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { auditEvents, db, locations, organizations, saasPlans, saasSubscriptions } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";

import { stopLocalTestRenewals } from "../services/business-test-renewal";
import { applyDueSaasDowngrade, clearPendingSaasDowngrade, effectiveSaasState, lockSaasOrganization, saasDay } from "../services/saas-subscriptions";

export const platformBusinessesRouter: IRouter = Router();
// Foundation authentication and platform-role middleware protects this prefix.
const path = "/admin/businesses";
const fields = {
  id: organizations.id, name: organizations.name,
  verifiedAt: organizations.verifiedAt, suspendedAt: organizations.suspendedAt,
};

platformBusinessesRouter.get(path, async (req, res) => {
  const { search, offset } = input(z.strictObject({
    search: z.string().trim().max(120).default(""), offset: z.coerce.number().int().min(0).max(1000000).default(0),
  }), req.query);
  const rows = await db.select({ ...fields, keepsLegacyFeatures: organizations.keepsLegacyFeatures, planCode: saasSubscriptions.planCode, periodEndsAt: saasSubscriptions.periodEndsAt,
    locationCount: db.$count(locations, eq(locations.organizationId, organizations.id)) })
    .from(organizations).leftJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
    .where(search ? sql`strpos(lower(${organizations.name}), lower(${search})) > 0` : undefined)
    .orderBy(asc(organizations.name), asc(organizations.id)).limit(21).offset(offset);
  res.json({ businesses: rows.slice(0, 20), hasMore: rows.length > 20 });
});

const planRank = ["starter", "professional", "business_pro", "enterprise"] as const;
platformBusinessesRouter.put(path + "/:id/plan-grants/:requestId", async (req, res) => {
  const orgId = uuid(req.params.id);
  const requestId = uuid(req.params.requestId);
  const { planCode, days, applyPlanRules } = input(z.strictObject({
    planCode: z.enum(planRank), days: z.number().int().min(1).max(365), applyPlanRules: z.boolean().default(false),
  }), req.body);
  const targetId = `${orgId}/${requestId}`;
  const action = `platform.business.plan_granted.${planCode}.${days}${applyPlanRules ? ".apply_rules" : ""}`;
  await db.transaction(async (tx) => {
    await lockSaasOrganization(tx, orgId);
    const [organization] = await tx.select({ pending: organizations.firstPaymentPending }).from(organizations).where(eq(organizations.id, orgId));
    if (organization?.pending) throw new HttpError(409, "Die Erstzahlung des Betriebs ist noch offen.", "FIRST_PAYMENT_PENDING");
    const [org] = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, orgId));
    if (!org) throw new HttpError(404, "Unternehmen nicht gefunden.");
    const [prior] = await tx.select({ action: auditEvents.action }).from(auditEvents).where(
      sql`${auditEvents.organizationId} = ${orgId} and ${auditEvents.targetId} = ${targetId}`);
    if (prior) {
      if (prior.action !== action) throw new HttpError(409, "Die Freigabe wurde bereits mit anderen Angaben gespeichert.");
      return;
    }
    const [plan] = await tx.select({ code: saasPlans.code }).from(saasPlans).where(eq(saasPlans.code, planCode));
    if (!plan) throw new HttpError(404, "Tarif nicht gefunden.");
    const now = new Date();
    await stopLocalTestRenewals(tx, orgId, now);
    const current = await applyDueSaasDowngrade(tx, orgId, now);
    const currentRank = planRank.findIndex((code) => code === current?.planCode);
    const active = current && ["active", "trial"].includes(effectiveSaasState(current, now));
    if (active && currentRank > planRank.indexOf(planCode)) throw new HttpError(409, "Ein höherer Tarif ist bereits aktiv.");
    const periodEndsAt = new Date(Math.max(+now + days * saasDay, active ? +current.periodEndsAt : 0));
    await clearPendingSaasDowngrade(tx, current);
    await tx.insert(saasSubscriptions).values({ organizationId: orgId, planCode, state: "active", periodEndsAt })
      .onConflictDoUpdate({ target: saasSubscriptions.organizationId, set: { planCode, state: "active", periodEndsAt, cancelAtPeriodEnd: false, pendingPlanCode: null } });
    if (applyPlanRules) await tx.update(organizations).set({ keepsLegacyFeatures: false }).where(eq(organizations.id, orgId));
    await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id, targetId, action });
  });
  res.status(204).end();
});

platformBusinessesRouter.put(path + "/:id", async (req, res) => {
  const id = uuid(req.params.id);
  const { action } = input(z.strictObject({
    action: z.enum(["verify", "unverify", "suspend", "reactivate"]),
  }), req.body);
  const updated = await db.transaction(async (tx) => {
    const [current] = await tx.select(fields).from(organizations).where(eq(organizations.id, id)).for("update");
    if (!current) throw new HttpError(404, "Unternehmen nicht gefunden.");
    if (action === "reactivate") {
      const [closure] = await tx.select().from(businessClosures).where(eq(businessClosures.organizationId, id));
      if (closure) throw new HttpError(409, "Ein stillgelegter Betrieb kann hier nicht reaktiviert werden.");
    }
    const now = sql`clock_timestamp()`;
    const changes = {
      verify: current.verifiedAt ? undefined : { verifiedAt: now },
      unverify: current.verifiedAt ? { verifiedAt: null } : undefined,
      suspend: current.suspendedAt ? undefined : { suspendedAt: now },
      reactivate: current.suspendedAt ? { suspendedAt: null } : undefined,
    }[action];
    if (!changes) return current;
    const [next] = await tx.update(organizations).set(changes).where(eq(organizations.id, id)).returning(fields);
    await tx.insert(auditEvents).values({ organizationId: id, actorId: req.identity!.id,
      targetId: id, action: "platform.business." + action });
    return next;
  });
  res.json(updated);
});

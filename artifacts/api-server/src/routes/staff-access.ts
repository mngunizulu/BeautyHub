import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { auditEvents, db, locations, memberships, staffPermissions } from "@workspace/db";
import { allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import { HttpError } from "../lib/http-error";
import { input, tenantId, uuid } from "../lib/input";
import type { BookingTransaction } from "../services/booking-quote";
import { assertTariffAccess, loadSaasEntitlements, loadTariffAccess } from "../services/saas-entitlements";

export const staffAccessRouter: IRouter = Router();
const root = "/organizations/:organizationId";
const path = root + "/staff-permissions";
const features = z.enum(["reports.read", "reports.export", "crm.edit", "services.edit", "appointments.status", "payments.record"]);

export async function reportPermissions(organizationId: string, userId: string, tx: Pick<BookingTransaction, "select"> = db) {
  if ((await loadTariffAccess(organizationId, tx)).entitlements.staffPermissions === "upgrade") return [];
  return tx.select({ locationId: staffPermissions.locationId, permission: staffPermissions.permission })
    .from(staffPermissions)
    .innerJoin(memberships, eq(memberships.id, staffPermissions.membershipId))
    .innerJoin(locations, and(eq(locations.id, staffPermissions.locationId), eq(locations.organizationId, organizationId)))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId),
      eq(memberships.role, "employee"), eq(memberships.status, "active")));
}

type Permission = z.infer<typeof features>;

export async function delegatedLocations(req: Request, permissions: Permission[], tx?: BookingTransaction) {
  if (req.organizationRole !== "employee") return undefined;
  const grants = await reportPermissions(tenantId(req), req.identity!.id, tx);
  const allowed = [...new Set(grants.filter(({ permission }) => permissions.includes(permission)).map(({ locationId }) => locationId))];
  if (!allowed.length) throw new HttpError(403, "Für diese Aktion fehlt die Filialfreigabe.", "FORBIDDEN");
  return allowed;
}

export async function requireStaffPermission(req: Request, permission: Permission, locationId: string | null, tx?: BookingTransaction) {
  const allowed = await delegatedLocations(req, [permission], tx);
  if (allowed && (!locationId || !allowed.includes(locationId))) {
    throw new HttpError(403, "Für diese Aktion fehlt die Filialfreigabe.", "FORBIDDEN");
  }
}

staffAccessRouter.get(path + "/me", requireAuthentication, requireOrganization, allowRoles("employee"), async (req, res) => {
  res.json(await reportPermissions(tenantId(req), req.identity!.id));
});

staffAccessRouter.get(path, requireAuthentication, requireOrganization, allowRoles("owner"), async (req, res) => {
  res.json(await db.select({ membershipId: staffPermissions.membershipId, locationId: staffPermissions.locationId,
    permission: staffPermissions.permission }).from(staffPermissions)
    .innerJoin(memberships, eq(memberships.id, staffPermissions.membershipId))
    .where(eq(memberships.organizationId, tenantId(req))));
});

staffAccessRouter.put(path + "/:memberId/:locationId/:permission", requireAuthentication, requireOrganization, allowRoles("owner"), async (req, res) => {
  const orgId = tenantId(req);
  const memberId = uuid(req.params.memberId);
  const locationId = uuid(req.params.locationId);
  const permission = input(features, req.params.permission);
  const { enabled } = input(z.strictObject({ enabled: z.boolean() }), req.body);
  const entitlements = enabled ? await loadSaasEntitlements(orgId) : undefined;
  if (entitlements) assertTariffAccess(entitlements, "staffPermissions");
  if (entitlements && permission === "reports.export") assertTariffAccess(entitlements, "advancedExports");
  await db.transaction(async (tx) => {
    const [member] = await tx.select({ status: memberships.status, role: memberships.role }).from(memberships)
      .where(and(eq(memberships.id, memberId), eq(memberships.organizationId, orgId))).for("update");
    const [location] = await tx.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.organizationId, orgId))).for("key share");
    if (!member || !location) throw new HttpError(404, "Mitgliedschaft oder Standort nicht gefunden.");
    if (member.status !== "active" || member.role !== "employee") throw new HttpError(409, "Die Freigabe gilt für aktive Mitarbeitende.");
    const changed = enabled
      ? await tx.insert(staffPermissions).values({ membershipId: memberId, locationId, permission })
        .onConflictDoNothing().returning()
      : await tx.delete(staffPermissions).where(and(eq(staffPermissions.membershipId, memberId),
        eq(staffPermissions.locationId, locationId), eq(staffPermissions.permission, permission))).returning();
    if (changed.length) await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id,
      targetId: [memberId, locationId, permission].join("/"), action: enabled ? "staff.permission_granted" : "staff.permission_revoked" });
  });
  res.status(204).end();
});

staffAccessRouter.get(root + "/audit-history", requireAuthentication, requireOrganization, allowRoles("owner"), async (req, res) => {
  const organizationId = tenantId(req);
  const { before, limit } = input(z.strictObject({
    before: z.uuid().optional(),
    limit: z.string().regex(/^(?:[1-9]|[1-4][0-9]|50)$/).transform(Number).optional(),
  }), req.query);
  res.json(await db.select({ id: auditEvents.id, action: auditEvents.action, targetId: auditEvents.targetId,
    actorId: auditEvents.actorId, createdAt: auditEvents.createdAt }).from(auditEvents)
    .where(and(eq(auditEvents.organizationId, organizationId), before ? sql`(${auditEvents.createdAt}, ${auditEvents.id}) < (
      SELECT cursor.created_at, cursor.id FROM audit_events cursor WHERE cursor.id = ${before} AND cursor.organization_id = ${organizationId}
    )` : undefined))
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id)).limit(limit ?? 50));
});

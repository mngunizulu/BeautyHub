import { erasureOpsRouter } from "./erasure";
import { operationsTariffsRouter } from "./operations-tariffs";
import { operationsBusinessesRouter } from "./operations-businesses";
import { clerkClient, getAuth } from "@clerk/express";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { db, internalRoles, platformStaff, platformStaffAudit, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { lockProviderIdentity, providerIdentityDigest } from "../services/identity";

export const operationsRouter = Router();
const path = "/ops";
const staffFields = {
  id: platformStaff.id, displayName: platformStaff.displayName, isOwner: platformStaff.isOwner,
  active: platformStaff.active, roles: platformStaff.roles,
};
const roleList = z.array(z.enum(internalRoles)).max(internalRoles.length).transform((roles) => [...new Set(roles)].sort());
const forbidden = () => new HttpError(403, "Ein aktives internes Bookity-Konto ist erforderlich.", "OPS_ACCESS_REQUIRED");

operationsRouter.use(path, async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const providerId = getAuth(req)?.userId;
  if (!providerId) throw new HttpError(401, "Bitte melde dich intern an.", "AUTHENTICATION_REQUIRED");
  const [staff] = await db.select(staffFields).from(platformStaff)
    .where(and(eq(platformStaff.providerId, providerId), eq(platformStaff.active, true)));
  if (!staff) throw forbidden();
  res.locals.platformStaff = staff;
  next();
});

operationsRouter.use(path + "/business-applications", (_req, res, next) => {
  const staff = res.locals.platformStaff as { isOwner: boolean; roles: readonly string[] };
  if (!staff.isOwner && !staff.roles.includes("onboarding")) throw forbidden();
  next();
});

operationsRouter.use(path + "/support-cases", (_req, res, next) => {
  const staff = res.locals.platformStaff as { isOwner: boolean; roles: readonly string[] };
  if (!staff.isOwner && !staff.roles.includes("support")) throw forbidden();
  next();
});

operationsRouter.get(path + "/session", (_req, res) => {
  res.json(res.locals.platformStaff);
});

operationsRouter.use([path + "/team", path + "/audit"], (_req, res, next) => {
  if (!res.locals.platformStaff.isOwner) throw forbidden();
  next();
});

operationsRouter.get(path + "/team", async (req, res) => {
  const { after } = input(z.strictObject({ after: z.uuid().optional() }), req.query);
  const items = await db.select(staffFields).from(platformStaff)
    .where(after ? lt(platformStaff.id, after) : undefined).orderBy(desc(platformStaff.id)).limit(21);
  const rows = items.slice(0, 20);
  res.json({ rows, nextCursor: items.length > 20 ? rows.at(-1)?.id : null });
});

operationsRouter.post(path + "/team", async (req, res) => {
  const { providerId, roles } = input(z.strictObject({
    providerId: z.string().regex(/^user_[A-Za-z0-9]{1,120}$/),
    roles: roleList,
  }), req.body);
  const profile = await clerkClient.users.getUser(providerId);
  const primary = profile.emailAddresses.find((address) => address.id === profile.primaryEmailAddressId);
  if (!primary || primary.verification?.status !== "verified")
    throw new HttpError(409, "Die separate Clerk-Identität braucht eine verifizierte Haupt-E-Mail-Adresse.");
  const displayName = [profile.firstName, profile.lastName].filter(Boolean).join(" ") || profile.username || "Internes Team";
  const actorId: string = res.locals.platformStaff.id;
  const item = await db.transaction(async (tx) => {
    await lockProviderIdentity(tx, providerIdentityDigest(providerId));
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.externalIdentityId, providerId));
    if (existing || profile.publicMetadata?.beautyhubBusinessInvitation)
      throw new HttpError(409, "Dieses Clerk-Konto ist bereits dem Kunden- oder Betriebsbereich zugeordnet.", "OPS_ACCOUNT_IN_USE");
    const [added] = await tx.insert(platformStaff).values({ providerId, roles, displayName })
      .onConflictDoNothing({ target: platformStaff.providerId }).returning(staffFields);
    if (!added) throw new HttpError(409, "Dieses interne Konto ist bereits hinterlegt.");
    await tx.insert(platformStaffAudit).values({ actorId, targetId: added.id, action: "staff_added", roles, active: true });
    return added;
  });
  res.status(201).json(item);
});

operationsRouter.put(path + "/team/:id", async (req, res) => {
  const id = uuid(req.params.id);
  const { roles, active } = input(z.strictObject({ roles: roleList, active: z.boolean() }), req.body);
  const actorId: string = res.locals.platformStaff.id;
  await db.transaction(async (tx) => {
    const [staff] = await tx.select(staffFields).from(platformStaff).where(eq(platformStaff.id, id)).for("update");
    if (!staff) throw new HttpError(404, "Internes Konto nicht gefunden.");
    if (staff.isOwner) throw new HttpError(409, "Das Plattform-Owner-Konto kann hier nicht geändert werden.");
    if (staff.active === active && [...staff.roles].sort().join() === roles.join()) return;
    await tx.update(platformStaff).set({ roles, active }).where(eq(platformStaff.id, id));
    await tx.insert(platformStaffAudit).values({ actorId, targetId: id, action: "staff_access_changed", roles, active });
  });
  res.status(204).end();
});

operationsRouter.get(path + "/audit", async (req, res) => {
  const { after } = input(z.strictObject({ after: z.uuid().optional() }), req.query);
  const items = await db.select().from(platformStaffAudit).where(after ? sql`
    (${platformStaffAudit.createdAt}, ${platformStaffAudit.id}) <
      (SELECT created_at, id FROM platform_staff_audit WHERE id = ${after}::uuid)
  ` : undefined).orderBy(desc(platformStaffAudit.createdAt), desc(platformStaffAudit.id)).limit(21);
  const rows = items.slice(0, 20);
  res.json({ rows, nextCursor: items.length > 20 ? rows.at(-1)?.id : null });
});

operationsRouter.use(operationsBusinessesRouter);

operationsRouter.use(operationsTariffsRouter);

operationsRouter.use(erasureOpsRouter);

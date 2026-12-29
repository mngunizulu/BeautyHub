import { saasEntitlements } from "../services/saas-entitlements";
import { desc, eq, lt } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { db, organizations, platformStaff, saasPlans, saasSubscriptions, tariffCatalog, tariffCatalogAudit } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input } from "../lib/input";
import { defaultTariffs, tariffCodes, tariffDependencies, tariffFeatures } from "../services/tariff-catalog";

export const operationsTariffsRouter = Router();
const path = "/ops/tariffs";
const requirement = (message: string) => new HttpError(409, message);
const revision = z.number().int().min(0);
const options = z.strictObject({
  profileLimit: z.number().int().min(1).max(10000).nullable(),
  emailLimit: z.number().int().min(1).max(10000000).nullable(),
  enabled: z.array(z.enum(tariffFeatures.map(([id]) => id))).max(tariffFeatures.length),
});
const configuration = z.record(z.enum(tariffCodes), options);

operationsTariffsRouter.use(path, (_req, res, next) => {
  const staff = res.locals.platformStaff;
  if (!staff.isOwner && !staff.roles.includes("billing")) throw new HttpError(403, "Abrechnungsrolle erforderlich.");
  next();
});

operationsTariffsRouter.get(path, async (_req, res) => {
  const [row] = await db.select().from(tariffCatalog).where(eq(tariffCatalog.id, 1));
  const plans = await db.select().from(saasPlans);
  res.json({ ...row, published: row!.published ?? defaultTariffs,
    plans: tariffCodes.map((code) => plans.find((plan) => plan.code === code)),
    features: tariffFeatures.map(([id, label, section, minimum]) => ({ id, label, section, required: minimum === 0 })),
  });
});

operationsTariffsRouter.put(path + "/draft", async (req, res) => {
  const { expectedRevision, draft } = input(z.strictObject({ expectedRevision: revision, draft: configuration }), req.body);
  for (const code of tariffCodes) {
    const enabled = new Set(draft[code].enabled);
    for (const [id, label, , minimum] of tariffFeatures) {
      if (minimum === 0 && !enabled.has(id)) throw new HttpError(400, `${label} ist eine Grundfunktion.`);
    }
    draft[code].enabled = tariffFeatures.map(([id]) => id).filter((id) => enabled.has(id));
  }
  const state = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(tariffCatalog).where(eq(tariffCatalog.id, 1)).for("update");
    if (row!.revision !== expectedRevision) throw requirement("Der Entwurf wurde inzwischen geändert. Bitte neu laden.");
    const before = row!.draft ?? row!.published ?? defaultTariffs;
    if (tariffCodes.every((code) => before[code].profileLimit === draft[code].profileLimit &&
      before[code].emailLimit === draft[code].emailLimit &&
      before[code].enabled.length === draft[code].enabled.length &&
      draft[code].enabled.every((id) => before[code].enabled.includes(id)))) return row;
    const next = expectedRevision + 1;
    await tx.update(tariffCatalog).set({ revision: next, draft }).where(eq(tariffCatalog.id, 1));
    await tx.insert(tariffCatalogAudit).values({ revision: next, actorId: res.locals.platformStaff.id,
      action: "draft_saved", beforeConfig: before, afterConfig: draft });
    return { ...row, revision: next, draft };
  });
  res.json(state);
});

operationsTariffsRouter.get(path + "/impact", async (req, res) => {
  const { after } = input(z.strictObject({ after: z.uuid().optional() }), req.query);
  const preview = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(tariffCatalog).where(eq(tariffCatalog.id, 1));
    if (!row?.draft) throw requirement("Bitte zuerst einen Entwurf speichern.");
    const current = row.published ?? defaultTariffs;
    const draft = row.draft;
    const changes = tariffCodes.flatMap((code) => {
      const flags = tariffFeatures.flatMap(([id, label]) => {
        const before = current[code].enabled.includes(id);
        const after = draft[code].enabled.includes(id);
        return before === after ? [] : [{ code, id, label, before: before ? "An" : "Aus", after: after ? "An" : "Aus" }];
      });
      const caps = (["profileLimit", "emailLimit"] as const).flatMap((key) => current[code][key] === draft[code][key] ? [] :
        [{ code, id: key, label: key === "profileLimit" ? "Profillimit" : "E-Mail-Kontingent",
          before: String(current[code][key] ?? "Nach Vereinbarung / unbegrenzt"), after: String(draft[code][key] ?? "Nach Vereinbarung / unbegrenzt") }]);
      return [...flags, ...caps];
    });
    const businesses = await tx.select({ id: organizations.id, name: organizations.name, subscription: saasSubscriptions,
      demo: organizations.isDemo, demoEnds: organizations.demoAccessEndsAt, demoPlan: organizations.demoPlanCode,
      legacy: organizations.keepsLegacyFeatures, pendingPayment: organizations.firstPaymentPending }).from(organizations)
      .leftJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
      .where(after ? lt(organizations.id, after) : undefined).orderBy(desc(organizations.id)).limit(26);
    const issues = tariffCodes.flatMap((code) => tariffDependencies
      .filter(([feature, dependency]) => draft[code].enabled.includes(feature) && !draft[code].enabled.includes(dependency))
      .map(([feature, dependency]) => ({ code, feature: tariffFeatures.find(([id]) => id === feature)![1],
        dependency: tariffFeatures.find(([id]) => id === dependency)![1] })));
    return { revision: row.revision, changes, issues, businesses: businesses.slice(0, 25).map(({ id, name, subscription, demo, demoEnds, demoPlan, legacy, pendingPayment }) => ({
        id, name, code: subscription?.planCode ?? null, demo, demoEnds, demoPlan, pendingPayment,
        access: saasEntitlements(legacy, subscription, demoEnds, current, pendingPayment, demoPlan),
        nextAccess: saasEntitlements(legacy, subscription, demoEnds, draft, pendingPayment, demoPlan),
      })),
      nextCursor: businesses.length > 25 ? businesses[24]!.id : null };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(preview);
});

operationsTariffsRouter.post(path + "/publish", async (req, res) => {
  if (!res.locals.platformStaff.isOwner) throw new HttpError(403, "Nur der Plattform-Owner darf veröffentlichen.");
  const { reviewedRevision } = input(z.strictObject({ reviewedRevision: revision, confirm: z.literal(true) }), req.body);
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(tariffCatalog).where(eq(tariffCatalog.id, 1)).for("update");
    if (!row?.draft || row.revision !== reviewedRevision) throw requirement("Bitte die aktuelle Auswirkungsvorschau prüfen.");
    const draft = row.draft;
    if (tariffCodes.some((code) => tariffDependencies.some(([feature, dep]) =>
      draft[code].enabled.includes(feature) && !draft[code].enabled.includes(dep))))
      throw requirement("Bitte zuerst die Abhängigkeiten im Entwurf korrigieren.");
    const next = row.revision + 1;
    await tx.update(tariffCatalog).set({ revision: next, published: draft, draft: null }).where(eq(tariffCatalog.id, 1));
    await tx.insert(tariffCatalogAudit).values({ revision: next, actorId: res.locals.platformStaff.id,
      action: "published", beforeConfig: row.published ?? defaultTariffs, afterConfig: draft });
  });
  res.status(204).end();
});

operationsTariffsRouter.get(path + "/audit", async (req, res) => {
  const { before } = input(z.strictObject({ before: z.coerce.number().int().positive().optional() }), req.query);
  const records = await db.select({ event: tariffCatalogAudit, actor: platformStaff.displayName })
    .from(tariffCatalogAudit).innerJoin(platformStaff, eq(platformStaff.id, tariffCatalogAudit.actorId))
    .where(before === undefined ? undefined : lt(tariffCatalogAudit.revision, before))
    .orderBy(desc(tariffCatalogAudit.revision)).limit(21);
  res.json({ rows: records.slice(0, 20), nextCursor: records.length > 20 ? records[19]!.event.revision : null });
});

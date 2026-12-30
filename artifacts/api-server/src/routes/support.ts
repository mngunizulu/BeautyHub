import { Router, type IRouter } from "express";
import { and, asc, desc, eq, isNull, isNotNull, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, platformStaff, supportAssignmentEvents, supportCases, supportMessages } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input, uuid } from "../lib/input";
import { requirePlatformIntake } from "../services/platform-settings";
import { requireAuthentication } from "../middlewares/authentication";

export const supportRouter: IRouter = Router();
const customerPath = "/me/support-cases";
// The foundation router applies platform authorization to /admin before this router.
const adminPath = "/admin/support-cases";
const opsPath = "/ops/support-cases";
const submission = z.strictObject({ body: z.string().trim().min(1).max(4000), requestId: z.uuid() });
const conflict = () => new HttpError(409, "Dieser Sendeschlüssel wurde bereits verwendet.");
const paging = z.object({ offset: z.coerce.number().int().min(0).max(1000000).default(0) });
const state = z.enum(["open", "resolved"]);
const fields = { id: supportCases.id, subject: supportCases.subject, state: supportCases.state, updatedAt: supportCases.updatedAt };
const missing = () => new HttpError(404, "Anfrage nicht gefunden.");

supportRouter.use(customerPath, requireAuthentication);
supportRouter.use(opsPath, (_req, res, next) => {
  const staff = res.locals.platformStaff as { isOwner: boolean; roles: readonly string[] } | undefined;
  if (!staff || !staff.isOwner && !staff.roles.includes("support"))
    throw new HttpError(403, "Interner Supportzugriff erforderlich.", "OPS_ACCESS_REQUIRED");
  next();
});
const queueKind = z.enum(["unassigned", "mine", "team", "resolved"]);
const currentStaff = (res: import("express").Response): string => res.locals.platformStaff.id;
const assignmentFields = { assignedStaffId: supportCases.assignedStaffId, assignedName: platformStaff.displayName, revision: supportCases.revision };

supportRouter.get(opsPath + "/team", async (_req, res) => {
  const members = await db.select({ id: platformStaff.id, name: platformStaff.displayName }).from(platformStaff)
    .where(and(eq(platformStaff.active, true), sql`(${platformStaff.isOwner} OR 'support' = ANY(${platformStaff.roles}))`))
    .orderBy(asc(platformStaff.displayName), asc(platformStaff.id));
  res.json(members);
});

supportRouter.get(customerPath + "/unread", async (req, res) => {
  const cases = await db.select({ id: supportCases.id, subject: supportCases.subject }).from(supportCases)
    .where(and(eq(supportCases.customerId, req.identity!.id), sql`exists (
      select 1 from ${supportMessages} where ${supportMessages.caseId} = ${supportCases.id}
        and ${supportMessages.kind} = 'staff'
        and (${supportCases.customerReadAt} is null or ${supportMessages.createdAt} > ${supportCases.customerReadAt})
    )`)).orderBy(desc(supportCases.updatedAt), asc(supportCases.id)).limit(21);
  res.set("Cache-Control", "no-store").json({ cases: cases.slice(0, 20), hasMore: cases.length > 20 });
});

supportRouter.put(customerPath + "/:id/read", async (req, res) => {
  const id = uuid(req.params.id);
  const { messageId } = input(z.strictObject({ messageId: z.uuid() }), req.body);
  const timestamp = sql`(select ${supportMessages.createdAt} from ${supportMessages}
    where ${supportMessages.id} = ${messageId} and ${supportMessages.caseId} = ${id} and ${supportMessages.kind} = 'staff')`;
  const result = await db.update(supportCases)
    .set({ customerReadAt: sql`greatest(${supportCases.customerReadAt}, ${timestamp})` })
    .where(and(eq(supportCases.id, id), eq(supportCases.customerId, req.identity!.id), sql`${timestamp} is not null`))
    .returning({ id: supportCases.id });
  if (!result.length) throw missing();
  res.status(204).end();
});

for (const [path, platform] of [[customerPath, false], [adminPath, true], [opsPath, true]] as const) {
  const internal = path === opsPath;
  supportRouter.get(path, async (req, res) => {
    const query: { offset: number; queue?: z.infer<typeof queueKind>; state?: z.infer<typeof state> } = internal
      ? input(paging.extend({ queue: queueKind.default("unassigned") }).strict(), req.query)
      : input(paging.extend({ state: state.optional() }).strict(), req.query);
    const queue = query.queue;
    const ownership = queue === "unassigned" ? isNull(supportCases.assignedStaffId)
      : queue === "mine" ? eq(supportCases.assignedStaffId, currentStaff(res))
      : queue === "team" ? isNotNull(supportCases.assignedStaffId) : undefined;
    const source = db.select(internal ? { ...fields, ...assignmentFields } : fields).from(supportCases);
    const rows = await (internal ? source.leftJoin(platformStaff, eq(supportCases.assignedStaffId, platformStaff.id)) : source).where(and(
      platform ? undefined : eq(supportCases.customerId, req.identity!.id),
      queue ? eq(supportCases.state, queue === "resolved" ? "resolved" : "open") : query.state ? eq(supportCases.state, query.state) : undefined,
      ownership,
    )).orderBy(desc(supportCases.updatedAt), asc(supportCases.id)).limit(21).offset(query.offset);
    res.json({ cases: rows.slice(0, 20), hasMore: rows.length > 20 });
  });

  supportRouter.get(path + "/:id", async (req, res) => {
    const id = uuid(req.params.id);
    const { offset } = input(paging.strict(), req.query);
    const result = await db.transaction(async (tx) => {
      const source = tx.select(internal ? { ...fields, ...assignmentFields } : fields).from(supportCases);
      const [entry] = await (internal ? source.leftJoin(platformStaff, eq(supportCases.assignedStaffId, platformStaff.id)) : source).where(and(eq(supportCases.id, id),
        platform ? undefined : eq(supportCases.customerId, req.identity!.id)));
      if (!entry) throw missing();
      const rows = await tx.select({
        id: supportMessages.id, kind: supportMessages.kind, body: supportMessages.body, createdAt: supportMessages.createdAt,
      }).from(supportMessages).where(eq(supportMessages.caseId, id))
        .orderBy(desc(supportMessages.createdAt), desc(supportMessages.id)).limit(51).offset(offset);
      const assignments = internal && offset === 0 ? await tx.select().from(supportAssignmentEvents)
        .where(eq(supportAssignmentEvents.caseId, id)).orderBy(desc(supportAssignmentEvents.createdAt), desc(supportAssignmentEvents.id)).limit(20) : undefined;
      return { ...entry, assignments, messages: rows.slice(0, 50).reverse(), hasOlder: rows.length > 50 };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    res.json(result);
  });

  if (internal) continue;
  supportRouter.post(path + "/:id/messages", async (req, res) => {
    const id = uuid(req.params.id);
    const { body, requestId } = input(submission, req.body);
    await db.transaction(async (tx) => {
      const [entry] = await tx.select({ state: supportCases.state, assigned: supportCases.assignedStaffId }).from(supportCases).where(and(
        eq(supportCases.id, id), platform ? undefined : eq(supportCases.customerId, req.identity!.id),
      )).for("update");
      if (!entry) throw missing();
      const [prior] = await tx.select().from(supportMessages).where(eq(supportMessages.id, requestId));
      if (prior) {
        if (prior.caseId !== id || prior.actorId !== req.identity!.id || prior.body !== body ||
            prior.kind !== (platform ? "staff" : "customer")) throw conflict();
        return;
      }
      if (platform && entry.assigned) throw new HttpError(409, "Dieser Fall wird im Management Center bearbeitet.");
      if (entry.state !== "open") throw new HttpError(409, "Diese Anfrage ist geschlossen.");
      const [sent] = await tx.insert(supportMessages).values({ id: requestId, caseId: id, body, kind: platform ? "staff" : "customer",
        actorId: req.identity!.id, createdAt: sql`clock_timestamp()` }).onConflictDoNothing().returning({ id: supportMessages.id });
      if (!sent) throw conflict();
      await tx.update(supportCases).set({ revision: sql`${supportCases.revision} + 1`, updatedAt: sql`clock_timestamp()` }).where(eq(supportCases.id, id));
    });
    res.status(204).end();
  });
}

supportRouter.post(customerPath, async (req, res) => {
  const { subject, body, requestId } = input(submission.extend({ subject: z.string().trim().min(1).max(120) }), req.body);
  const actorId = req.identity!.id;
  const entry = await db.transaction(async (tx) => {
    const [created] = await tx.insert(supportCases).values({ id: requestId, subject, customerId: actorId })
      .onConflictDoNothing().returning(fields);
    if (created) {
      await requirePlatformIntake(tx, "supportIntakeOpen");
      await tx.insert(supportMessages).values({ caseId: created.id, actorId, kind: "customer", body });
      return { data: created, status: 201 };
    }
    const [prior] = await tx.select(fields).from(supportCases)
      .where(and(eq(supportCases.id, requestId), eq(supportCases.customerId, actorId)));
    if (!prior || prior.subject !== subject) throw conflict();
    const [original] = await tx.select({ body: supportMessages.body }).from(supportMessages)
      .where(eq(supportMessages.caseId, requestId)).orderBy(asc(supportMessages.createdAt), asc(supportMessages.id)).limit(1);
    if (original?.body !== body) throw conflict();
    return { data: prior, status: 200 };
  });
  res.status(entry.status).json(entry.data);
});

supportRouter.put(adminPath + "/:id/state", async (req, res) => {
  const id = uuid(req.params.id);
  const { state: next } = input(z.strictObject({ state }), req.body);
  await db.transaction(async (tx) => {
    const [entry] = await tx.select({ state: supportCases.state, assigned: supportCases.assignedStaffId }).from(supportCases).where(eq(supportCases.id, id)).for("update");
    if (!entry) throw missing();
    if (entry.assigned) throw new HttpError(409, "Dieser Fall wird im Management Center bearbeitet.");
    if (entry.state === next) return;
    await tx.update(supportCases).set({ state: next, revision: sql`${supportCases.revision} + 1`, updatedAt: sql`clock_timestamp()` }).where(eq(supportCases.id, id));
    await tx.insert(supportMessages).values({ caseId: id, actorId: req.identity!.id, kind: next === "resolved" ? "resolved" : "reopened",
      body: "", createdAt: sql`clock_timestamp()` });
  });
  res.status(204).end();
});

const revision = z.number().int().min(0).max(2147483647);
const stale = () => new HttpError(409, "Der Fall wurde inzwischen geändert. Bitte prüfe den aktuellen Verlauf.", "SUPPORT_CASE_CHANGED");
const requireAssignee = (assigned: string | null, staff: string) => {
  if (assigned !== staff) throw new HttpError(409, "Nur die aktuell zuständige Person darf diesen Fall bearbeiten.", "SUPPORT_ASSIGNMENT_REQUIRED");
};

supportRouter.put(opsPath + "/:id/assignment", async (req, res) => {
  const id = uuid(req.params.id);
  const staff = currentStaff(res);
  const { action, target, reason, expectedRevision } = input(z.strictObject({
    action: z.enum(["claim", "transfer", "takeover"]), target: z.uuid().optional(),
    reason: z.string().trim().min(1).max(500).optional(), expectedRevision: revision,
  }), req.body);
  if (action !== "claim" && !reason || action === "transfer" && !target || action !== "transfer" && target)
    throw new HttpError(400, "Für Übergabe und Übernahme ist eine Begründung erforderlich.");
  await db.transaction(async (tx) => {
    const [entry] = await tx.select().from(supportCases).where(eq(supportCases.id, id)).for("update");
    if (!entry) throw missing();
    if (entry.revision !== expectedRevision) throw stale();
    if (action === "claim" && entry.assignedStaffId)
      throw new HttpError(409, "Diese Anfrage wurde bereits übernommen.", "SUPPORT_ASSIGNMENT_REQUIRED");
    if (action === "transfer") requireAssignee(entry.assignedStaffId, staff);
    if (action === "takeover" && (!entry.assignedStaffId || entry.assignedStaffId === staff))
      throw new HttpError(409, "Dieser Fall kann derzeit nicht übernommen werden.");
    const next = target ?? staff;
    if (next === entry.assignedStaffId) throw new HttpError(409, "Der Fall ist bereits dieser Person zugewiesen.");
    const [recipient] = await tx.select({ id: platformStaff.id }).from(platformStaff)
      .where(and(eq(platformStaff.id, next), eq(platformStaff.active, true), sql`(${platformStaff.isOwner} OR 'support' = ANY(${platformStaff.roles}))`)).for("share");
    if (!recipient) throw new HttpError(409, "Das Zielkonto ist für Support nicht aktiv.");
    await tx.update(supportCases).set({ assignedStaffId: next, revision: entry.revision + 1 }).where(eq(supportCases.id, id));
    await tx.insert(supportAssignmentEvents).values({ caseId: id, performedBy: staff, previousStaffId: entry.assignedStaffId, nextStaffId: next, reason });
  });
  res.status(204).end();
});

supportRouter.post(opsPath + "/:id/messages", async (req, res) => {
  const id = uuid(req.params.id);
  const staff = currentStaff(res);
  const { body, requestId, expectedRevision } = input(submission.extend({ expectedRevision: revision }), req.body);
  await db.transaction(async (tx) => {
    const [entry] = await tx.select().from(supportCases).where(eq(supportCases.id, id)).for("update");
    if (!entry) throw missing();
    requireAssignee(entry.assignedStaffId, staff);
    const [prior] = await tx.select().from(supportMessages).where(eq(supportMessages.id, requestId));
    if (prior) {
      if (prior.caseId !== id || prior.platformStaffId !== staff || prior.body !== body || prior.kind !== "staff") throw conflict();
      return;
    }
    if (entry.revision !== expectedRevision) throw stale();
    if (entry.state !== "open") throw new HttpError(409, "Diese Anfrage ist geschlossen.");
    const [added] = await tx.insert(supportMessages).values({ id: requestId, caseId: id, body, kind: "staff", platformStaffId: staff,
      createdAt: sql`clock_timestamp()` }).onConflictDoNothing().returning({ id: supportMessages.id });
    if (!added) throw conflict();
    await tx.update(supportCases).set({ revision: entry.revision + 1, updatedAt: sql`clock_timestamp()` }).where(eq(supportCases.id, id));
  });
  res.status(204).end();
});

supportRouter.put(opsPath + "/:id/state", async (req, res) => {
  const id = uuid(req.params.id);
  const staff = currentStaff(res);
  const { state: next, expectedRevision } = input(z.strictObject({ state, expectedRevision: revision }), req.body);
  await db.transaction(async (tx) => {
    const [entry] = await tx.select().from(supportCases).where(eq(supportCases.id, id)).for("update");
    if (!entry) throw missing();
    requireAssignee(entry.assignedStaffId, staff);
    if (entry.revision !== expectedRevision) throw stale();
    if (entry.state === next) return;
    await tx.update(supportCases).set({ state: next, revision: entry.revision + 1, updatedAt: sql`clock_timestamp()` }).where(eq(supportCases.id, id));
    await tx.insert(supportMessages).values({ caseId: id, platformStaffId: staff, kind: next === "resolved" ? "resolved" : "reopened",
      body: "", createdAt: sql`clock_timestamp()` });
  });
  res.status(204).end();
});

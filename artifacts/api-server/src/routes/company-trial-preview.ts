import { companyEvidenceFingerprint } from "../services/company-trials";
import { Router } from "express";
import { eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { businessApplications, businessApplicationEvents, companyTrialIdentities, companyTrialVerifications, db } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input } from "../lib/input";
import { loadIdentity } from "../middlewares/authentication";

export const companyTrialPreviewRouter = Router();
const pageSize = 20;

companyTrialPreviewRouter.get("/admin/company-trial-preview", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const user = await loadIdentity(req, { provision: false });
  if (!user) throw new HttpError(401, "Bitte melde dich an.", "AUTHENTICATION_REQUIRED");
  if (!user.isPlatformAdmin) throw new HttpError(403, "Administratorzugriff erforderlich.", "FORBIDDEN");

  const { after } = input(z.strictObject({ after: z.uuid().optional() }), req.query);
  const { rows } = await db.execute(sql`
    WITH page AS MATERIALIZED (
      SELECT id FROM organizations
      WHERE NOT is_demo ${after ? sql`AND id > ${after}::uuid` : sql``}
      ORDER BY id LIMIT ${pageSize + 1}
    ), history AS (
      SELECT h.organization_id, count(*)::int AS total, min(h.created_at) AS first_trial_at
      FROM saas_changes h JOIN page p ON p.id = h.organization_id
      WHERE h.action = 'trial' GROUP BY h.organization_id
    ), branches AS (
      SELECT l.organization_id, count(*)::int AS total
      FROM locations l JOIN page p ON p.id = l.organization_id GROUP BY l.organization_id
    )
    SELECT p.id AS "organizationId", a.id AS "applicationId",
      coalesce(branches.total, 0) AS "locationCount", coalesce(history.total, 0) AS "trialCount",
      history.first_trial_at AS "firstTrialAt", s.state AS "subscriptionState",
      CASE
        WHEN nullif(btrim(a.details->>'register'), '') IS NOT NULL THEN 'register_declared'
        WHEN lower(btrim(a.details->>'legalForm')) ~ '(^|[^a-z])(einzelunternehmen|einzelunternehmer(in)?|gbr|gesellschaft bürgerlichen rechts)([^a-z]|$)'
          AND nullif(btrim(a.details->>'representative'), '') IS NOT NULL
          AND nullif(btrim(a.details->>'street'), '') IS NOT NULL
          AND nullif(btrim(a.details->>'houseNumber'), '') IS NOT NULL
          AND nullif(btrim(a.details->>'postalCode'), '') IS NOT NULL
          AND nullif(btrim(a.details->>'city'), '') IS NOT NULL THEN 'name_address_declared'
        ELSE 'no_suitable_evidence'
      END AS "identityEvidence",
      v.company_id AS "verifiedCompanyId", coalesce(c.consumed_at IS NOT NULL, false) AS "trialUsed",
      array_remove(ARRAY[
        CASE WHEN v.company_id IS NULL THEN 'identity_unverified' END,
        CASE WHEN history.total IS NULL AND NOT coalesce(c.history_reviewed, false) THEN 'trial_history_missing' END,
        CASE WHEN history.total > 1 THEN 'multiple_trial_entries' END
      ], NULL) AS "reviewReasons"
    FROM page p
    LEFT JOIN business_applications a ON a.organization_id = p.id AND a.status = 'approved'
    LEFT JOIN company_trial_verifications v ON v.application_id = a.id
    LEFT JOIN company_trial_identities c ON c.id = v.company_id
    LEFT JOIN saas_subscriptions s ON s.organization_id = p.id
    LEFT JOIN history ON history.organization_id = p.id
    LEFT JOIN branches ON branches.organization_id = p.id
    ORDER BY p.id
  `);
  const companies = rows.slice(0, pageSize);
  res.json({ companies, nextCursor: rows.length > pageSize ? companies.at(-1)?.organizationId : null });
});


const evidenceField = z.string().trim().min(1).max(160);
const verificationInput = z.strictObject({
  evidence: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("register"), office: evidenceField, registerType: z.enum(["HRA", "HRB", "GsR", "PR", "GnR", "VR"]), number: z.string().trim().regex(/^\d{1,15}(?:\s*\p{L}{1,5})?$/u) }),
    z.strictObject({ type: z.literal("name_address"), legalForm: z.enum(["sole", "gbr"]), fullNames: z.array(evidenceField).min(1).max(30) }),
  ]),
  history: z.enum(["unknown", "unused", "used"]).default("unknown"),
  confirmed: z.literal(true),
});
const verificationPath = "/admin/business-applications/:id/company-trial-evidence";

companyTrialPreviewRouter.put([verificationPath, verificationPath.replace("/admin/", "/ops/")], async (req, res) => {
  res.set("Cache-Control", "no-store");
  // The operations router has already enforced the internal onboarding role.
  const staffId: string | undefined = res.locals.platformStaff?.id;
  const user = staffId ? undefined : await loadIdentity(req, { provision: false });
  if (!staffId && !user) throw new HttpError(401, "Bitte melde dich an.", "AUTHENTICATION_REQUIRED");
  if (!staffId && !user?.isPlatformAdmin) throw new HttpError(403, "Administratorzugriff erforderlich.", "FORBIDDEN");

  const id = input(z.uuid(), req.params.id);
  const { evidence, history } = input(verificationInput, req.body);
  const result = await db.transaction(async (tx) => {
    const [application] = await tx.select().from(businessApplications).where(eq(businessApplications.id, id)).for("update");
    const details = application?.details;
    if (!application || !details || !["submitted", "awaiting_final", "approved"].includes(application.status))
      throw new HttpError(409, "Ein prüfbarer Vollantrag ist erforderlich.");

    let fields: string[];
    if (evidence.type === "register") {
      fields = [evidence.office, evidence.registerType, evidence.number.replace(/\s+/gu, "")];
    } else {
      const names = evidence.fullNames.map((name) => name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("de-DE")).sort();
      const sole = evidence.legalForm === "sole";
      if (new Set(names).size !== names.length || (sole ? names.length !== 1 : names.length < 2)
        || ![details.street, details.houseNumber, details.postalCode, details.city, details.legalName].every((field) => field?.trim())) {
        throw new HttpError(400, "Vollständige bürgerliche Namen und die Anschrift aus dem Vollantrag sind erforderlich.");
      }
      fields = [evidence.legalForm, ...(sole ? [] : [details.legalName]), ...names, details.street, details.houseNumber, details.postalCode, details.city];
    }
    const fingerprint = await companyEvidenceFingerprint(tx, evidence.type, fields);
    await tx.insert(companyTrialIdentities).values({ fingerprint }).onConflictDoNothing();
    const [company] = await tx.select().from(companyTrialIdentities).where(eq(companyTrialIdentities.fingerprint, fingerprint)).for("update");
    const [prior] = await tx.select().from(companyTrialVerifications).where(eq(companyTrialVerifications.applicationId, id));
    if (prior && prior.companyId !== company!.id)
      throw new HttpError(409, "Für diesen Antrag wurde bereits eine andere Firmenidentität bestätigt. Bitte manuell klären.");

    const { rows: [historical] } = await tx.execute<{ firstTrialAt: string | null; activeTrial: boolean }>(sql`
      WITH related AS (
        SELECT a.organization_id FROM company_trial_verifications v
        JOIN business_applications a ON a.id = v.application_id
        WHERE v.company_id = ${company!.id} AND a.status = 'approved' AND a.organization_id IS NOT NULL
        UNION SELECT ${application.organizationId}::uuid WHERE ${application.organizationId}::uuid IS NOT NULL
      ), trial_events AS (
        SELECT h.created_at FROM saas_changes h JOIN related r ON r.organization_id = h.organization_id
        WHERE h.action = 'trial'
        UNION ALL
        SELECT h.created_at FROM platform_business_audit h JOIN related r ON r.organization_id = h.organization_id
        WHERE h.action = 'demo_granted'
      )
      SELECT (SELECT min(created_at)::text FROM trial_events) AS "firstTrialAt",
        EXISTS (SELECT 1 FROM saas_subscriptions s JOIN related r ON r.organization_id = s.organization_id
          WHERE s.state = 'trial') AS "activeTrial"
    `);
    const firstTrialAt = historical?.firstTrialAt;
    const consumedAt = company!.consumedAt ?? (firstTrialAt ? new Date(firstTrialAt) : history === "used" ? new Date() : null);
    if (!consumedAt && history === "unused" && historical?.activeTrial)
      throw new HttpError(409, "Der vorhandene Trial ohne Historieneintrag muss manuell geklärt werden.");
    const historyReviewed = !!consumedAt || (!historical?.activeTrial && (company!.historyReviewed || history === "unused"));
    const verifiedAt = new Date();
    await tx.update(companyTrialIdentities).set({ consumedAt, historyReviewed }).where(eq(companyTrialIdentities.id, company!.id));
    const verification = { companyId: company!.id, evidenceType: evidence.type, verifiedBy: user?.id ?? null, verifiedAt };
    await tx.insert(companyTrialVerifications).values({ applicationId: id, ...verification })
      .onConflictDoUpdate({ target: companyTrialVerifications.applicationId, set: verification });
    if (!prior || prior.verifiedAt < application.updatedAt || company!.historyReviewed !== historyReviewed || !company!.consumedAt && consumedAt) {
      await tx.insert(businessApplicationEvents).values({ applicationId: id, actorId: user?.id, platformStaffId: staffId, action: "company_trial_evidence_verified",
        fromStatus: application.status, toStatus: application.status });
    }
    return { companyId: company!.id, historyReviewed, trialUsed: !!consumedAt };
  });
  res.json(result);
});


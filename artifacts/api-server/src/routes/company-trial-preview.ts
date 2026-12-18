import { Router } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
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
      -- Current application fields are self-reported. No company-verification record exists yet.
      array_remove(ARRAY[
        'identity_unverified',
        CASE WHEN history.total IS NULL THEN 'trial_history_missing' END,
        CASE WHEN history.total > 1 THEN 'multiple_trial_entries' END
      ], NULL) AS "reviewReasons"
    FROM page p
    LEFT JOIN business_applications a ON a.organization_id = p.id AND a.status = 'approved'
    LEFT JOIN saas_subscriptions s ON s.organization_id = p.id
    LEFT JOIN history ON history.organization_id = p.id
    LEFT JOIN branches ON branches.organization_id = p.id
    ORDER BY p.id
  `);
  const companies = rows.slice(0, pageSize);
  res.json({ companies, nextCursor: rows.length > pageSize ? companies.at(-1)?.organizationId : null });
});


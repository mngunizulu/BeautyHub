import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { loadIdentity } from "../middlewares/authentication";
import { input } from "../lib/input";

export const accountMigrationPreviewRouter: IRouter = Router();
const pageSize = 20;

// Authenticate without provisioning a local account, even for an unknown caller.
accountMigrationPreviewRouter.get("/admin/account-migration-preview", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const user = await loadIdentity(req, { provision: false });
  if (!user) throw new HttpError(401, "Bitte melde dich an.", "AUTHENTICATION_REQUIRED");
  if (!user.isPlatformAdmin) throw new HttpError(403, "Administratorzugriff erforderlich.", "FORBIDDEN");

  const { after } = input(z.strictObject({ after: z.uuid().optional() }), req.query);
  const { rows } = await db.execute(sql`
    WITH candidates AS MATERIALIZED (
      SELECT u.id, u.is_platform_admin, u.deletion_requested_at, u.email_verified
      FROM users u
      WHERE u.account_domain IS NULL
        ${after ? sql`AND u.id > ${after}::uuid` : sql``}
        AND (
          EXISTS (SELECT 1 FROM business_memberships m WHERE m.user_id = u.id AND m.status = 'active')
          OR EXISTS (SELECT 1 FROM employees e WHERE e.user_id = u.id AND e.active)
        )
      ORDER BY u.id
      LIMIT ${pageSize + 1}
    ), private_counts AS (
      SELECT b.user_id, 'bookings' AS kind, count(*)::int AS total FROM bookings b JOIN candidates c ON c.id = b.user_id GROUP BY b.user_id
      UNION ALL SELECT p.user_id, 'paymentReferences', count(*)::int FROM payment_provider_references p JOIN candidates c ON c.id = p.user_id GROUP BY p.user_id
      UNION ALL SELECT p.user_id, 'packages', count(*)::int FROM customer_packages p JOIN candidates c ON c.id = p.user_id GROUP BY p.user_id
      UNION ALL SELECT s.customer_id, 'supportCases', count(*)::int FROM support_cases s JOIN candidates c ON c.id = s.customer_id GROUP BY s.customer_id
      UNION ALL SELECT f.user_id, 'favorites', count(*)::int FROM favorites f JOIN candidates c ON c.id = f.user_id GROUP BY f.user_id
      UNION ALL SELECT w.user_id, 'waitlist', count(*)::int FROM booking_waitlist w JOIN candidates c ON c.id = w.user_id GROUP BY w.user_id
      UNION ALL SELECT a.user_id, 'loyaltyAwards', count(*)::int FROM loyalty_awards a JOIN candidates c ON c.id = a.user_id GROUP BY a.user_id
      UNION ALL SELECT l.user_id, 'loyaltyRedemptions', count(*)::int FROM loyalty_redemptions l JOIN candidates c ON c.id = l.user_id GROUP BY l.user_id
      UNION ALL SELECT p.user_id, 'policyAcceptances', count(*)::int FROM policy_acceptances p JOIN candidates c ON c.id = p.user_id GROUP BY p.user_id
      UNION ALL SELECT m.user_id, 'marketingPreferences', count(*)::int FROM business_marketing_preferences m JOIN candidates c ON c.id = m.user_id GROUP BY m.user_id
      UNION ALL SELECT b.user_id, 'bookingBlocks', count(*)::int FROM customer_booking_blocks b JOIN candidates c ON c.id = b.user_id GROUP BY b.user_id
      UNION ALL SELECT r.reporter_id, 'reviewReports', count(*)::int FROM booking_review_reports r JOIN candidates c ON c.id = r.reporter_id GROUP BY r.reporter_id
    ), activity AS (
      SELECT user_id, jsonb_object_agg(kind, total) AS counts FROM private_counts GROUP BY user_id
    ), roles AS (
      SELECT m.user_id, jsonb_agg(jsonb_build_object('organizationId', m.organization_id,
        'role', m.role, 'status', m.status) ORDER BY m.organization_id) AS memberships
      FROM business_memberships m JOIN candidates c ON c.id = m.user_id GROUP BY m.user_id
    ), staff AS (
      SELECT e.user_id, jsonb_agg(jsonb_build_object('id', e.id, 'organizationId', e.organization_id,
        'locationId', e.location_id, 'active', e.active) ORDER BY e.id) AS links,
        bool_or(e.active AND m.id IS NULL) AS inconsistent
      FROM employees e JOIN candidates c ON c.id = e.user_id
      LEFT JOIN business_memberships m ON m.user_id = e.user_id AND m.organization_id = e.organization_id AND m.status = 'active'
      GROUP BY e.user_id
    ), invitations AS (
      SELECT i.created_by, count(*)::int AS total
      FROM staff_invitations i JOIN candidates c ON c.id = i.created_by
      WHERE i.accepted_at IS NULL AND i.expires_at > now() GROUP BY i.created_by
    )
    SELECT c.id, CASE WHEN activity.counts IS NULL THEN 'business_only_candidate' ELSE 'mixed' END AS classification,
      coalesce(activity.counts, '{}'::jsonb) AS "privateCounts",
      coalesce(roles.memberships, '[]'::jsonb) AS memberships,
      coalesce(staff.links, '[]'::jsonb) AS "staffLinks",
      coalesce(invitations.total, 0) AS "pendingInvitations",
      array_remove(ARRAY[
        CASE WHEN c.is_platform_admin THEN 'platform_admin' END,
        CASE WHEN c.deletion_requested_at IS NOT NULL THEN 'deletion_requested' END,
        CASE WHEN NOT c.email_verified THEN 'identity_unverified' END,
        CASE WHEN staff.inconsistent THEN 'staff_without_active_membership' END,
        CASE WHEN invitations.total > 0 THEN 'pending_invitations' END,
        CASE WHEN activity.counts ? 'supportCases' THEN 'support_context_review' END
      ], NULL) AS blockers
    FROM candidates c
    LEFT JOIN activity ON activity.user_id = c.id
    LEFT JOIN roles ON roles.user_id = c.id
    LEFT JOIN staff ON staff.user_id = c.id
    LEFT JOIN invitations ON invitations.created_by = c.id
    ORDER BY c.id
  `);
  const accounts = rows.slice(0, pageSize);
  res.json({
    accounts,
    nextCursor: rows.length > pageSize ? accounts.at(-1)?.id ?? null : null,
  });
});

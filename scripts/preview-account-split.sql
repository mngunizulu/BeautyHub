\set ON_ERROR_STOP on
-- Run against the explicitly selected preview database with the three internal UUIDs.
BEGIN READ ONLY;

WITH input AS (
  SELECT :'actor_id'::uuid AS actor_id, :'source_id'::uuid AS source_id, :'target_id'::uuid AS target_id
), source_roles AS (
  SELECT m.id, m.organization_id, m.role, o.name AS organization_name
  FROM business_memberships m JOIN input i ON i.source_id = m.user_id
  JOIN organizations o ON o.id = m.organization_id
  WHERE m.status = 'active'
), source_staff AS (
  SELECT e.id, e.organization_id, e.location_id
  FROM employees e JOIN input i ON i.source_id = e.user_id
  WHERE e.active
), private_activity AS (
  SELECT 'bookings' AS kind, b.user_id, count(*)::int AS total FROM bookings b JOIN input i ON b.user_id IN (i.source_id, i.target_id) GROUP BY b.user_id
  UNION ALL SELECT 'paymentReferences', p.user_id, count(*)::int FROM payment_provider_references p JOIN input i ON p.user_id IN (i.source_id, i.target_id) GROUP BY p.user_id
  UNION ALL SELECT 'packages', p.user_id, count(*)::int FROM customer_packages p JOIN input i ON p.user_id IN (i.source_id, i.target_id) GROUP BY p.user_id
  UNION ALL SELECT 'favorites', f.user_id, count(*)::int FROM favorites f JOIN input i ON f.user_id IN (i.source_id, i.target_id) GROUP BY f.user_id
  UNION ALL SELECT 'supportCases', s.customer_id, count(*)::int FROM support_cases s JOIN input i ON s.customer_id IN (i.source_id, i.target_id) GROUP BY s.customer_id
  UNION ALL SELECT 'waitlist', w.user_id, count(*)::int FROM booking_waitlist w JOIN input i ON w.user_id IN (i.source_id, i.target_id) GROUP BY w.user_id
  UNION ALL SELECT 'loyaltyAwards', a.user_id, count(*)::int FROM loyalty_awards a JOIN input i ON a.user_id IN (i.source_id, i.target_id) GROUP BY a.user_id
  UNION ALL SELECT 'loyaltyRedemptions', r.user_id, count(*)::int FROM loyalty_redemptions r JOIN input i ON r.user_id IN (i.source_id, i.target_id) GROUP BY r.user_id
  UNION ALL SELECT 'policyAcceptances', p.user_id, count(*)::int FROM policy_acceptances p JOIN input i ON p.user_id IN (i.source_id, i.target_id) GROUP BY p.user_id
  UNION ALL SELECT 'marketingPreferences', p.user_id, count(*)::int FROM business_marketing_preferences p JOIN input i ON p.user_id IN (i.source_id, i.target_id) GROUP BY p.user_id
  UNION ALL SELECT 'bookingBlocks', b.user_id, count(*)::int FROM customer_booking_blocks b JOIN input i ON b.user_id IN (i.source_id, i.target_id) GROUP BY b.user_id
  UNION ALL SELECT 'reviewReports', r.reporter_id, count(*)::int FROM booking_review_reports r JOIN input i ON r.reporter_id IN (i.source_id, i.target_id) GROUP BY r.reporter_id
)
SELECT jsonb_pretty(jsonb_build_object(
  'sourceId', i.source_id, 'targetId', i.target_id,
  'sourceDomain', source.account_domain, 'targetDomain', target.account_domain,
  'activeMembershipsToTransfer', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.organization_id) FROM source_roles r), '[]'::jsonb),
  'activeStaffLinksToTransfer', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM source_staff e), '[]'::jsonb),
  'privateRecordsKeptBySource', coalesce((SELECT jsonb_object_agg(kind, total) FROM private_activity WHERE user_id = i.source_id), '{}'::jsonb),
  'blockers', array_remove(ARRAY[
    CASE WHEN i.source_id = i.target_id THEN 'same_account' END,
    CASE WHEN source.id IS NULL OR target.id IS NULL THEN 'missing_account' END,
    CASE WHEN source.is_platform_admin OR target.is_platform_admin THEN 'platform_admin_account' END,
    CASE WHEN source.deletion_requested_at IS NOT NULL OR target.deletion_requested_at IS NOT NULL THEN 'open_deletion_request' END,
    CASE WHEN NOT coalesce(source.email_verified AND target.email_verified, false) THEN 'unverified_stored_email' END,
    CASE WHEN source.account_domain IS NOT NULL THEN 'source_domain_already_assigned' END,
    CASE WHEN target.account_domain = 'consumer' THEN 'target_is_consumer' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM source_roles) THEN 'source_has_no_active_membership' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM private_activity WHERE user_id = i.source_id) THEN 'source_has_no_private_records' END,
    CASE WHEN EXISTS (SELECT 1 FROM private_activity WHERE user_id = i.target_id) THEN 'target_has_private_records' END,
    CASE WHEN EXISTS (SELECT 1 FROM business_memberships m WHERE m.user_id = i.target_id) THEN 'target_has_membership_history' END,
    CASE WHEN EXISTS (SELECT 1 FROM employees e WHERE e.user_id = i.target_id) THEN 'target_has_staff_history' END,
    CASE WHEN EXISTS (SELECT 1 FROM source_staff e WHERE NOT EXISTS (SELECT 1 FROM source_roles m WHERE m.organization_id = e.organization_id)) THEN 'staff_without_active_membership' END,
    CASE WHEN EXISTS (SELECT 1 FROM staff_invitations s WHERE s.created_by = i.source_id AND s.accepted_at IS NULL AND s.expires_at > now()) THEN 'pending_issued_invitations' END,
    CASE WHEN EXISTS (SELECT 1 FROM support_cases s WHERE s.customer_id = i.source_id) THEN 'support_context_review' END
  ], NULL),
  'requiresIndependentClerkSessionVerification', true
))
FROM input i
JOIN users actor ON actor.id = i.actor_id AND actor.is_platform_admin AND actor.email_verified
LEFT JOIN users source ON source.id = i.source_id
LEFT JOIN users target ON target.id = i.target_id
\gset
\echo :jsonb_pretty

ROLLBACK;


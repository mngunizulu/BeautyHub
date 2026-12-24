-- Align the old seed catalogue with the approved onboarding standard prices.
UPDATE saas_plans SET monthly_cents = 3999 WHERE code = 'starter' AND monthly_cents = 2900;
--> statement-breakpoint
-- Preserve the existing five-location allowance for currently assigned Professional accounts.
UPDATE organizations SET contract_location_limit = 5
WHERE contract_location_limit IS NULL
  AND EXISTS (SELECT 1 FROM saas_subscriptions s WHERE s.organization_id = organizations.id AND s.plan_code = 'professional'
    AND s.state IN ('active', 'trial') AND s.period_ends_at > now())
  AND EXISTS (SELECT 1 FROM saas_plans WHERE code = 'professional' AND monthly_cents = 7900 AND location_limit = 5);
--> statement-breakpoint
UPDATE saas_plans SET monthly_cents = 8999, location_limit = CASE WHEN location_limit = 5 THEN 3 ELSE location_limit END
WHERE code = 'professional' AND monthly_cents = 7900;

ALTER TABLE business_application_payments
  ADD COLUMN scheduled_billing boolean NOT NULL DEFAULT false,
  ADD COLUMN free_period_ends_at timestamptz,
  ADD COLUMN first_due_at timestamptz,
  ADD COLUMN sepa_notice_sent_at timestamptz,
  ADD COLUMN subscription_cancelled_at timestamptz;

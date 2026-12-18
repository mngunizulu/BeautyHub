ALTER TABLE "organizations" ADD COLUMN "contract_location_limit" integer;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "enterprise_offer" jsonb;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "activation_mail_queued" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "activation_mail_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "activation_mail_retry_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_applications" ADD COLUMN "activation_mail_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "business_application_payments" ADD COLUMN "location_limit" integer;
--> statement-breakpoint
CREATE FUNCTION beautyhub_check_membership_domain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'active' AND EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND account_domain = 'consumer') THEN
    RAISE EXCEPTION 'A consumer account cannot receive an active business membership' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER business_membership_account_domain
BEFORE INSERT OR UPDATE OF user_id, status, role ON business_memberships
FOR EACH ROW EXECUTE FUNCTION beautyhub_check_membership_domain();
--> statement-breakpoint
CREATE FUNCTION beautyhub_check_first_payment_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.published AND EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id AND first_payment_pending) THEN
    RAISE EXCEPTION 'Business publication requires confirmed first payment' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER first_payment_publication
BEFORE INSERT OR UPDATE OF published, organization_id ON locations
FOR EACH ROW EXECUTE FUNCTION beautyhub_check_first_payment_publication();

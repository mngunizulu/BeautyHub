ALTER TABLE "crm_location_grants"
  DROP CONSTRAINT "crm_location_grants_pkey",
  ADD CONSTRAINT "crm_location_grants_membership_id_location_id_pk" PRIMARY KEY ("membership_id", "location_id");
--> statement-breakpoint
CREATE INDEX "crm_location_grants_location_idx" ON "crm_location_grants" USING btree ("location_id");

CREATE TABLE "crm_location_grants" (
	"membership_id" uuid PRIMARY KEY NOT NULL,
	"location_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm_customers" ADD COLUMN "location_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_location_grants" ADD CONSTRAINT "crm_location_grants_membership_id_business_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."business_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_location_grants" ADD CONSTRAINT "crm_location_grants_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_customers" ADD CONSTRAINT "crm_customers_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crm_customers_location_name_idx" ON "crm_customers" USING btree ("location_id","name","id");
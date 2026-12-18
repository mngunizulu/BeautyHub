CREATE TABLE "staff_permissions" (
	"membership_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"permission" text NOT NULL,
	CONSTRAINT "staff_permissions_membership_id_location_id_permission_pk" PRIMARY KEY("membership_id","location_id","permission")
);
--> statement-breakpoint
ALTER TABLE "staff_permissions" ADD CONSTRAINT "staff_permissions_membership_id_business_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."business_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_permissions" ADD CONSTRAINT "staff_permissions_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_permissions_location_idx" ON "staff_permissions" USING btree ("location_id");
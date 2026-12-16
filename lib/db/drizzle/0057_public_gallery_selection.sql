ALTER TABLE "locations" ADD COLUMN "public_gallery_photo_ids" uuid[];
--> statement-breakpoint
ALTER TABLE "locations" ALTER COLUMN "public_gallery_photo_ids" SET DEFAULT ARRAY[]::uuid[];

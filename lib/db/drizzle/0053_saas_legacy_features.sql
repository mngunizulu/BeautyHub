-- Existing organizations already had access to both features.
ALTER TABLE "organizations" ADD COLUMN "keeps_legacy_features" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "keeps_legacy_features" SET DEFAULT false;

CREATE TABLE customer_public_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 60),
  enabled boolean NOT NULL DEFAULT false,
  show_photo boolean NOT NULL DEFAULT false,
  badges jsonb NOT NULL DEFAULT '[]'::jsonb
);

--> statement-breakpoint
ALTER TABLE customer_profile_photos ADD COLUMN version uuid NOT NULL DEFAULT gen_random_uuid();

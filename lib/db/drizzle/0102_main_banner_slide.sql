ALTER TABLE homepage_banner_slides
  DROP CONSTRAINT homepage_banner_slides_pkey,
  DROP CONSTRAINT homepage_banner_slides_position_key,
  DROP CONSTRAINT homepage_banner_slides_position_check,
  ALTER COLUMN photo_id DROP NOT NULL,
  ADD PRIMARY KEY (position),
  ADD UNIQUE (photo_id),
  ADD CHECK (position BETWEEN 0 AND 8);
--> statement-breakpoint
CREATE UNIQUE INDEX homepage_banner_main_slide_unique ON homepage_banner_slides ((photo_id IS NULL)) WHERE photo_id IS NULL;

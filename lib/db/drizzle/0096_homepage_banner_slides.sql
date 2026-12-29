CREATE TABLE homepage_banner_slides (
  photo_id uuid PRIMARY KEY REFERENCES homepage_photos(id) ON DELETE CASCADE,
  position integer NOT NULL UNIQUE CHECK (position BETWEEN 0 AND 7),
  duration_seconds integer NOT NULL CHECK (duration_seconds BETWEEN 3 AND 60)
);

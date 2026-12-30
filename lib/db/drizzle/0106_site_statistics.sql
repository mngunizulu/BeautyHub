CREATE TABLE "site_statistic_daily" (
  "day" date NOT NULL,
  "event" text NOT NULL,
  "total" integer NOT NULL,
  PRIMARY KEY ("day", "event")
);

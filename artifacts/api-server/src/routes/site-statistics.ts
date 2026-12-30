import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { input } from "../lib/input";

export const siteStatisticsRouter = Router();
const eventName = z.enum(["home_view", "services_view", "business_view", "availability_checked", "booking_confirmed", "booking_failed"]);

siteStatisticsRouter.post("/site-statistics", rateLimit({ windowMs: 60000, limit: 30 }), async (req, res) => {
  const { event } = input(z.strictObject({ event: eventName }), req.body);
  await db.execute(sql`insert into site_statistic_daily (day, event, total)
    values ((now() at time zone 'UTC')::date, ${event}, 1)
    on conflict (day, event) do update set total = site_statistic_daily.total + 1`);
  res.status(204).end();
});

siteStatisticsRouter.get("/admin/site-statistics", async (_req, res) => {
  const result = await db.execute(sql`select event, sum(total)::int as total
    from site_statistic_daily where day >= (now() at time zone 'UTC')::date - 29
    group by event order by event`);
  res.set("Cache-Control", "no-store").json(result.rows);
});

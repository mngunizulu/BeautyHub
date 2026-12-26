import { publishedTariffs } from "./tariff-catalog";
import { asc, ne } from "drizzle-orm";
import { db, saasPlans } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export async function onboardingOffers(enterprise: { amountCents: number; locationLimit: number } | null,
  database: typeof db | BookingTransaction = db) {
  const standard = await database.select({ code: saasPlans.code, name: saasPlans.name,
    amountCents: saasPlans.monthlyCents, locationLimit: saasPlans.locationLimit })
    .from(saasPlans).where(ne(saasPlans.code, "enterprise")).orderBy(asc(saasPlans.monthlyCents));
  const catalog = await publishedTariffs(database);
  const plans = enterprise ? [...standard, { code: "enterprise" as const, name: "Enterprise", ...enterprise }] : standard;
  return plans.map((plan) => ({ ...plan, ...catalog[plan.code] }));
}

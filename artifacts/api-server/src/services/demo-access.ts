import { desc } from "drizzle-orm";
import { db, demoSettings } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export async function demoDuration(database: Pick<BookingTransaction, "select"> = db) {
  const [setting] = await database.select({ days: demoSettings.days }).from(demoSettings).orderBy(desc(demoSettings.id)).limit(1);
  return setting?.days ?? 14;
}

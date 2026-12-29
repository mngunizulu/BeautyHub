import { stripeTestConfig } from "./stripe-test";

export const freeBillingPeriod = 7 * 86400000;

export function scheduledBillingEnabled() {
  const config = stripeTestConfig();
  return process.env.BEAUTYHUB_STRIPE_TEST_SCHEDULED_BILLING === "1"
    && !!config && ["localhost", "127.0.0.1"].includes(config.origin.hostname);
}

const berlinCalendar = new Intl.DateTimeFormat("en", { timeZone: "Europe/Berlin", year: "numeric", month: "numeric", day: "numeric" });

function dateParts(date: Date) {
  const parts = berlinCalendar.formatToParts(date);
  return ["year", "month", "day"].map((key) => Number(parts.find(({ type }) => type === key)?.value)) as [number, number, number];
}

// 12:00 Berlin avoids DST transition hours. Retain the original day after February.
export function nextBillingMonth(period: Date, anchor: Date) {
  const [year, month] = dateParts(period);
  const [, , day] = dateParts(anchor);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const noon = new Date(Date.UTC(year, month, Math.min(lastDay, day), 12));
  const hour = Number(new Intl.DateTimeFormat("en", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(noon));
  noon.setUTCHours(24 - hour);
  return noon;
}

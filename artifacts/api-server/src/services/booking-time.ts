export const minute = 60_000;
const day = 24 * 60 * minute;

export function localClock(timezone: string) {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  return (instant: number) => {
    const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  };
}

export function dateNumber(date: string) {
  return Date.parse(date + "T00:00:00Z");
}

type LocalMinute = Readonly<{ instant: number; time: string }>;

// Only civil time is shared across requests. Availability and tenant data are read afresh.
const localDays = new Map<string, readonly LocalMinute[]>();
const localDayLimit = 64;

export function localDayMinutes(date: string, timezone: string): readonly LocalMinute[] {
  const key = `${timezone}:${date}`;
  const cached = localDays.get(key);
  if (cached) {
    localDays.delete(key);
    localDays.set(key, cached);
    return cached;
  }

  const origin = dateNumber(date);
  const clock = localClock(timezone);
  const minutes: LocalMinute[] = [];
  // Enumerate actual instants so skipped wall times never appear and folded times remain distinct.
  for (let instant = origin - 14 * 60 * minute; instant < origin + day + 14 * 60 * minute; instant += minute) {
    const local = clock(instant);
    if (local.date === date) minutes.push(Object.freeze({ instant, time: local.time }));
  }
  const result = Object.freeze(minutes);
  localDays.set(key, result);
  if (localDays.size > localDayLimit) localDays.delete(localDays.keys().next().value!);
  return result;
}

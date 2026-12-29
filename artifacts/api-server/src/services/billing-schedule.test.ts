import { describe, expect, it } from "vitest";
import { nextBillingMonth } from "./billing-schedule";

describe("individual billing anchor", () => {
  it("returns to the original day after a shorter month and keeps German local time", () => {
    const anchor = new Date("2028-01-31T13:00:00Z");
    const february = nextBillingMonth(anchor, anchor);
    expect(february.toISOString()).toBe("2028-02-29T11:00:00.000Z");
    expect(nextBillingMonth(february, anchor).toISOString()).toBe("2028-03-31T10:00:00.000Z");
  });

  it("uses the German calendar date for a midnight-adjacent anchor", () => {
    const anchor = new Date("2027-01-30T23:30:00Z");
    expect(nextBillingMonth(anchor, anchor).toISOString()).toBe("2027-02-28T11:00:00.000Z");
  });
});

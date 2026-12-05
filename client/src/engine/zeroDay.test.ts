import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { moneyFound } from "./moneyFound";
import { emptyProfile, firstJobProfile, type Profile } from "./types";
import { addMonths, median, netWorth, recordSnapshot, zeroDay } from "./zeroDay";

const TODAY = "2026-12-07";

const withHistory = (values: number[], start = "2026-01", current = values[values.length - 1]): Profile => {
  const p = emptyProfile();
  p.history = values.map((v, i) => ({ month: addMonths(start, i), netWorth: v }));
  p.debts = current < 0 ? [{ id: "d", name: "Loan", balance: -current, apr: 5, minPayment: 100 }] : [];
  p.accounts = current > 0 ? [{ id: "a", name: "Cash", type: "cash", balance: current }] : [];
  return p;
};

describe("month arithmetic", () => {
  it("rolls over years", () => {
    expect(addMonths("2026-11", 1)).toBe("2026-12");
    expect(addMonths("2026-11", 2)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-06", 18)).toBe("2027-12");
  });
});

describe("Zero Day", () => {
  it("projects the example member to June 2027", () => {
    const p = firstJobProfile();
    expect(netWorth(p)).toBe(-5150);
    const z = zeroDay(p, TODAY);
    expect(z.status).toBe("projected");
    expect(z.month).toBe("2027-06"); // 5,150 / ~800 a month = 7 months after November
  });
  it("comes sooner with the open moves", () => {
    const p = firstJobProfile();
    const z = zeroDay(p, TODAY, moneyFound(p, TODAY));
    expect(z.withMoves!.monthsAway).toBeLessThan(z.monthsAway!);
  });
  it("uses the median, so one windfall month doesn't pull the date in", () => {
    const steady = zeroDay(withHistory([-10000, -9500, -9000, -8500, -8000]), TODAY);
    const windfall = zeroDay(withHistory([-10000, -9500, -9000, -4000, -3500], "2026-01", -8000), TODAY);
    expect(windfall.pace).toBe(500);
    expect(windfall.month).toBe(steady.month);
  });
  it("needs three months of history", () => {
    expect(zeroDay(withHistory([-5000, -4500]), TODAY).status).toBe("need_history");
  });
  it("ignores changes across a gap in history", () => {
    const p = withHistory([-9000, -8000]);
    p.history.push({ month: "2026-06", netWorth: -1000 }, { month: "2026-07", netWorth: -900 });
    expect(zeroDay(p, TODAY).status).toBe("need_history");
  });
  it("says so when net worth isn't rising", () => {
    expect(zeroDay(withHistory([-5000, -5100, -5200, -5300]), TODAY).status).toBe("not_at_this_pace");
  });
  it("is reached when net worth is already positive", () => {
    expect(zeroDay(withHistory([100, 200, 300]), TODAY).status).toBe("reached");
  });
  it("never projects a month before the last snapshot, and more pace never means later", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 1, max: 5000 }), fc.integer({ min: 1, max: 5000 }), (debt, a, b) => {
        const slow = zeroDay(withHistory([-debt - 3 * a, -debt - 2 * a, -debt - a, -debt]), TODAY);
        const fast = zeroDay(withHistory([-debt - 3 * (a + b), -debt - 2 * (a + b), -debt - (a + b), -debt]), TODAY);
        if (slow.status === "projected") expect(slow.month! > "2026-04").toBe(true);
        if (slow.status === "projected") expect(fast.status === "projected" && fast.month! <= slow.month!).toBe(true);
        if (debt / (a + b) <= 360) expect(fast.status).toBe("projected");
      }),
    );
  });
});

describe("snapshots", () => {
  it("replaces the month and keeps order", () => {
    const h = recordSnapshot([{ month: "2026-10", netWorth: 1 }, { month: "2026-11", netWorth: 2 }], "2026-11", 5);
    expect(h).toEqual([{ month: "2026-10", netWorth: 1 }, { month: "2026-11", netWorth: 5 }]);
  });
  it("median of an even list averages the middle two", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

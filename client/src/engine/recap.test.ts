import { describe, expect, it } from "vitest";
import { logFound, moneyFound } from "./moneyFound";
import { lastRecapMonth, monthlyRecap, yearReceipt } from "./recap";
import { firstJobProfile } from "./types";

const TODAY = "2026-12-05";

describe("monthly recap", () => {
  it("recaps the last completed month from snapshots", () => {
    const p = firstJobProfile();
    const month = lastRecapMonth(p, TODAY)!;
    expect(month).toBe("2026-11");
    const r = monthlyRecap(p, moneyFound(p, TODAY), month)!;
    expect(r.netWorth).toBe(-5150);
    const oct = p.history.find((h) => h.month === "2026-10")!.netWorth;
    expect(r.change).toBe(-5150 - oct);
  });
  it("calls a month 'best yet' only against at least three earlier months", () => {
    const p = firstJobProfile();
    p.history = [
      { month: "2026-01", netWorth: -1000 },
      { month: "2026-02", netWorth: -900 },
      { month: "2026-03", netWorth: -700 },
    ];
    expect(monthlyRecap(p, moneyFound(p, TODAY), "2026-03")!.bestYet).toBe(false);
    p.history.push({ month: "2026-04", netWorth: -650 }, { month: "2026-05", netWorth: -300 });
    expect(monthlyRecap(p, moneyFound(p, TODAY), "2026-05")!.bestYet).toBe(true);
  });
  it("never recaps the current month", () => {
    const p = firstJobProfile();
    p.history.push({ month: "2026-12", netWorth: 0 });
    expect(lastRecapMonth(p, TODAY)).toBe("2026-11");
  });
});

describe("year receipt", () => {
  it("lists only what was captured that year and keeps waiting money out of the total", () => {
    const p = firstJobProfile();
    let mf = moneyFound(p, TODAY);
    const f5 = mf.open.find((o) => o.key === "F5")!;
    p.found = logFound(p.found, f5, "captured", TODAY);
    p.benefits.hsaOpened = true;
    mf = moneyFound(p, TODAY);
    const r = yearReceipt(mf, 2026);
    expect(r.lines.map((l) => l.key)).toContain("F5");
    expect(r.yearly + r.oneTime).toBe(r.lines.reduce((s, l) => s + l.amount, 0));
    expect(r.waiting).toBe(mf.totals.waitingYearly);
    expect(yearReceipt(mf, 2025).lines).toHaveLength(0);
  });
});

import { describe, expect, it } from "vitest";
import { HISTORICAL_RETURNS } from "./historicalReturns";
import { bootstrapSuccess, extraContributionForTarget, simulateRetirement, type SimInput } from "./simulation";

const retiree = (withdrawalRate: number, stockShare = 0.6, years = 30): SimInput => ({
  age: 65,
  retirementAge: 65,
  planToAge: 65 + years,
  startBalance: 1_000_000,
  annualContribution: 0,
  annualWithdrawal: 1_000_000 * withdrawalRate,
  stockShare,
});

describe("historical data", () => {
  it("is contiguous with plausible values", () => {
    const years = HISTORICAL_RETURNS.map((r) => r[0]);
    expect(years[0]).toBe(1928);
    years.forEach((y, i) => expect(y).toBe(1928 + i));
    for (const [, s, b, t, inf] of HISTORICAL_RETURNS) {
      for (const v of [s, b, t, inf]) expect(Math.abs(v)).toBeLessThan(1);
    }
    // Spot checks against well-known years: 1931 and 2008 crashes, 1980 inflation.
    const year = (y: number) => HISTORICAL_RETURNS.find((r) => r[0] === y)!;
    expect(year(1931)[1]).toBeLessThan(-0.4);
    expect(year(2008)[1]).toBeLessThan(-0.35);
    expect(year(1980)[4]).toBeGreaterThan(0.1);
  });
});

describe("retirement simulation", () => {
  it("is certain with no withdrawals and impossible when spending exceeds savings", () => {
    expect(simulateRetirement(retiree(0), 200).successProbability).toBe(1);
    expect(simulateRetirement({ ...retiree(0), annualWithdrawal: 2_000_000 }, 200).successProbability).toBe(0);
  });

  it("is deterministic for a given seed", () => {
    expect(simulateRetirement(retiree(0.045), 300).successProbability).toBe(simulateRetirement(retiree(0.045), 300).successProbability);
  });

  it("success never rises with a higher withdrawal rate or falls with more saving", () => {
    let prev = 1;
    for (const w of [0.03, 0.035, 0.04, 0.045, 0.05, 0.06, 0.07]) {
      const s = bootstrapSuccess(retiree(w), 500);
      expect(s).toBeLessThanOrEqual(prev);
      prev = s;
    }
    const saver = { ...retiree(0.05), age: 40, startBalance: 100_000, annualWithdrawal: 50_000 };
    expect(bootstrapSuccess({ ...saver, annualContribution: 30_000 }, 500)).toBeGreaterThanOrEqual(bootstrapSuccess({ ...saver, annualContribution: 10_000 }, 500));
  });

  it("solves for the extra saving that reaches a target success rate", () => {
    const saver: SimInput = { age: 35, retirementAge: 65, planToAge: 95, startBalance: 50_000, annualContribution: 6_000, annualWithdrawal: 40_000, stockShare: 0.7 };
    const extra = extraContributionForTarget(saver, 0.85);
    expect(extra).toBeGreaterThan(0);
    expect(bootstrapSuccess({ ...saver, annualContribution: saver.annualContribution + extra }, 1000)).toBeGreaterThanOrEqual(0.85);
    expect(bootstrapSuccess({ ...saver, annualContribution: saver.annualContribution + extra - 120 }, 1000)).toBeLessThan(0.85);
  });

  /**
   * External check against published research. Bengen (1994, Journal of Financial
   * Planning) found a 4% inflation-adjusted initial withdrawal survived every
   * 30-year US window he tested with 50–75% stocks, with the mid-1960s retirees
   * as the binding case.
   *
   * On Damodaran's series this does NOT fully reproduce: 4% fails for start
   * years in 1964–1969 (money runs out at ~89–94), while 3.5% survives every
   * window. Likely causes: 10-year Treasuries (Bengen: intermediate-term
   * governments) lost more in the 1970s inflation, and we fail a year whose full
   * withdrawal can't be paid. See docs/ADVICE_EVIDENCE.md, R6. The test pins what
   * the data shows, so a change to the model or data that moves it is noticed.
   */
  it("agrees with Bengen on where the 4% rule is tight, and finds it slightly tighter", () => {
    for (const stocks of [0.5, 0.6, 0.75]) {
      const at4 = simulateRetirement(retiree(0.04, stocks), 100);
      expect(at4.historicalNoWrap.cohorts).toBeGreaterThan(60);
      expect(at4.historicalNoWrap.success).toBeGreaterThan(0.9);
      expect(at4.historicalNoWrap.success).toBeLessThan(1);
      // Every failing window starts in the 1960s — Bengen's worst era.
      const failed = at4.cohorts.filter((c) => c.fits && c.depletedAtAge !== null);
      expect(failed.length).toBeGreaterThan(0);
      for (const c of failed) {
        expect(c.startYear).toBeGreaterThanOrEqual(1960);
        expect(c.startYear).toBeLessThanOrEqual(1969);
      }
      expect(simulateRetirement(retiree(0.035, stocks), 100).historicalNoWrap.success).toBe(1);
    }
    expect(simulateRetirement(retiree(0.06, 0.6), 100).historicalNoWrap.success).toBeLessThan(0.8);
  });
});

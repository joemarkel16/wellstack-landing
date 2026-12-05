/**
 * Differential tests: WellStack's planning math vs numpy-financial, an
 * independent reference implementation (fixtures from scripts/gen-fixtures.py).
 * Agreement is required to the cent.
 */
import { describe, expect, it } from "vitest";
import fin from "../../test-vectors/finance.json";
import { futureValue, planDebtPayoff, requiredMonthly } from "./advisor";

const cents = (a: number, b: number) => Math.abs(a - b) <= 0.005 + Math.abs(b) * 1e-12;

describe(`matches ${fin.source} to the cent`, () => {
  it(`future value (${fin.fv.length} cases, npf.fv)`, () => {
    const bad = fin.fv.filter((c) => !cents(futureValue(c.present, c.monthly, c.rate, c.years), c.fv));
    expect(bad).toEqual([]);
  });

  it(`required monthly saving (${fin.pmt.length} cases, npf.pmt)`, () => {
    const bad = fin.pmt.filter((c) => !cents(requiredMonthly(c.present, c.target, c.rate, c.years), c.pmt));
    expect(bad).toEqual([]);
  });

  it(`loan payoff months and total interest (${fin.loans.length} cases, npf.nper + npf.fv)`, () => {
    const bad = fin.loans.filter((c) => {
      const plan = planDebtPayoff([{ id: "x", name: "Loan", balance: c.balance, apr: c.apr, minPayment: c.payment }], 0, "avalanche");
      return plan.months !== c.months || !cents(plan.totalInterest, Math.round(c.totalInterest * 100) / 100);
    });
    expect(bad).toEqual([]);
  });
});

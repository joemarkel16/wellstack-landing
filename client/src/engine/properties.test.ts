/**
 * Property-based tests (fast-check): invariants that must hold for ANY input,
 * not just the hand-picked examples in advisor.test.ts.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { advise, futureValue, planDebtPayoff, requiredMonthly } from "./advisor";
import { emptyProfile, type Debt, type Profile } from "./types";

const money = (max: number) => fc.integer({ min: 0, max: max * 100 }).map((c) => c / 100);
const debtArb = fc.record({
  id: fc.uuid(),
  name: fc.constant("d"),
  balance: money(50_000).filter((b) => b > 1),
  apr: fc.integer({ min: 0, max: 3500 }).map((x) => x / 100),
  minPayment: money(1_500),
}) as fc.Arbitrary<Debt>;
/**
 * Debts whose minimum covers a month of interest plus 1/480 of the balance, so each pays off
 * inside the planner's 600-month horizon. (Interest + $10 was not enough: $6,000.01 at 0% with a
 * $10 minimum takes 601 months, which the planner rightly reports as never paying off.)
 */
const amortizing = debtArb.map((d) => ({
  ...d,
  minPayment: Math.max(d.minPayment, Math.ceil((d.balance * d.apr) / 1200 + d.balance / 480) + 10),
}));

const profileArb: fc.Arbitrary<Profile> = fc
  .record({
    net: money(20_000),
    gross: money(300_000),
    needs: money(8_000),
    wants: money(4_000),
    cash: money(80_000),
    retire: money(500_000),
    debts: fc.array(amortizing, { maxLength: 4 }),
    contrib: fc.integer({ min: 0, max: 20 }),
    match: fc.integer({ min: 0, max: 8 }),
    age: fc.integer({ min: 20, max: 60 }),
    variable: fc.boolean(),
    deps: fc.integer({ min: 0, max: 3 }),
    spend: money(150_000),
  })
  .map((r) => {
    const p = emptyProfile();
    p.about = { age: r.age, retirementAge: Math.max(r.age + 1, 65), dependents: r.deps, incomeStability: r.variable ? "variable" : "stable" };
    p.income = { monthlyNet: r.net, grossAnnual: r.gross };
    p.expenses = [
      { id: "n", name: "Needs", monthly: r.needs, kind: "need" },
      { id: "w", name: "Wants", monthly: r.wants, kind: "want" },
    ];
    p.accounts = [
      { id: "c", name: "Cash", type: "cash", balance: r.cash },
      { id: "r", name: "401k", type: "retirement", balance: r.retire },
    ];
    p.debts = r.debts;
    p.retirement = { ...p.retirement, contributionPct: r.contrib, employerMatchPct: r.match, desiredAnnualSpend: r.spend, guaranteedIncome: 0 };
    return p;
  });

describe("debt payoff invariants", () => {
  it("avalanche never pays more total interest than snowball", () => {
    fc.assert(
      fc.property(fc.array(amortizing, { minLength: 1, maxLength: 5 }), money(2_000), (debts, extra) => {
        const av = planDebtPayoff(debts, extra, "avalanche");
        const sb = planDebtPayoff(debts, extra, "snowball");
        expect(av.totalInterest).toBeLessThanOrEqual(sb.totalInterest + 0.01);
      }),
      { numRuns: 400 },
    );
  });

  it("paying more each month never takes longer or costs more interest", () => {
    fc.assert(
      fc.property(fc.array(amortizing, { minLength: 1, maxLength: 5 }), money(1_000), money(1_000), (debts, a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const pLo = planDebtPayoff(debts, lo, "avalanche");
        const pHi = planDebtPayoff(debts, hi, "avalanche");
        expect(pHi.months).toBeLessThanOrEqual(pLo.months);
        expect(pHi.totalInterest).toBeLessThanOrEqual(pLo.totalInterest + 0.01);
      }),
      { numRuns: 300 },
    );
  });

  it("total paid = starting balance + interest, and every debt ends at zero", () => {
    fc.assert(
      fc.property(fc.array(amortizing, { minLength: 1, maxLength: 5 }), money(1_000), (debts, extra) => {
        const p = planDebtPayoff(debts, extra, "snowball");
        const start = debts.reduce((s, d) => s + d.balance, 0);
        expect(Math.abs(p.totalPaid - (start + p.totalInterest))).toBeLessThan(0.05);
        expect(p.balances.at(-1)).toBe(0);
        expect(p.payoffOrder).toHaveLength(debts.length);
      }),
      { numRuns: 300 },
    );
  });
});

describe("time-value-of-money invariants", () => {
  const rate = fc.integer({ min: 0, max: 1500 }).map((x) => x / 10000);
  it("futureValue is monotone in contribution, rate and time", () => {
    fc.assert(
      fc.property(money(500_000), money(5_000), money(500), rate, fc.integer({ min: 1, max: 50 }), (pv, m, dm, r, y) => {
        expect(futureValue(pv, m + dm, r, y)).toBeGreaterThanOrEqual(futureValue(pv, m, r, y) - 1e-6);
        expect(futureValue(pv, m, r + 0.01, y)).toBeGreaterThanOrEqual(futureValue(pv, m, r, y) - 1e-6);
        expect(futureValue(pv, m, r, y + 1)).toBeGreaterThanOrEqual(futureValue(pv, m, r, y) - 1e-6);
      }),
    );
  });
  it("requiredMonthly inverts futureValue", () => {
    fc.assert(
      fc.property(money(100_000), money(5_000), rate, fc.integer({ min: 1, max: 50 }), (pv, m, r, y) => {
        const fv = futureValue(pv, m, r, y);
        expect(Math.abs(requiredMonthly(pv, fv, r, y) - m)).toBeLessThan(1e-6 * Math.max(1, m));
      }),
    );
  });
});

describe("advice invariants", () => {
  it("money allocated across recommendations never exceeds the monthly surplus", () => {
    fc.assert(
      fc.property(profileArb, (p) => {
        const a = advise(p);
        const allocated = a.recommendations.reduce((s, r) => s + (r.monthly ?? 0), 0);
        expect(allocated).toBeLessThanOrEqual(Math.max(0, a.cashFlow.surplus) + 0.01);
        for (const r of a.recommendations) expect(r.monthly ?? 0).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 60 },
    );
  }, 60_000);

  it("the score stays in 0–100 and more take-home pay never lowers it", () => {
    fc.assert(
      fc.property(profileArb, money(5_000), (p, raise) => {
        const before = advise(p).score;
        const after = advise({ ...p, income: { ...p.income, monthlyNet: p.income.monthlyNet + raise } }).score;
        expect(before).toBeGreaterThanOrEqual(0);
        expect(before).toBeLessThanOrEqual(100);
        expect(after).toBeGreaterThanOrEqual(before);
      }),
      { numRuns: 60 },
    );
  }, 60_000);

  it("negative cash flow always comes first", () => {
    fc.assert(
      fc.property(profileArb, (p) => {
        const a = advise(p);
        if (a.cashFlow.income > 0 && a.cashFlow.surplus < 0) expect(a.recommendations[0].id).toBe("negative-cash-flow");
      }),
      { numRuns: 60 },
    );
  }, 60_000);
});

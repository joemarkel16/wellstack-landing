import { describe, expect, it } from "vitest";
import { advise, cashFlow, emergencyFund, futureValue, goalPlans, planDebtPayoff, requiredMonthly, retirementProjection } from "./advisor";
import { emptyProfile, sampleProfile, type Profile } from "./types";

const profile = (patch: Partial<Profile> = {}): Profile => ({ ...emptyProfile(), ...patch });

describe("cash flow", () => {
  it("splits needs, wants and debt minimums", () => {
    const p = profile({
      income: { monthlyNet: 5000, grossAnnual: 80000 },
      expenses: [
        { id: "1", name: "Rent", monthly: 2000, kind: "need" },
        { id: "2", name: "Fun", monthly: 500, kind: "want" },
      ],
      debts: [{ id: "d", name: "Card", balance: 1000, apr: 20, minPayment: 100 }],
    });
    const cf = cashFlow(p);
    expect(cf.surplus).toBe(2400);
    expect(cf.needsShare).toBeCloseTo(0.42);
    expect(cf.wantsShare).toBeCloseTo(0.1);
  });
});

describe("emergency fund", () => {
  it("raises the target for variable income and dependents", () => {
    const p = profile({
      about: { age: 30, retirementAge: 65, dependents: 2, incomeStability: "variable" },
      expenses: [{ id: "1", name: "Rent", monthly: 1000, kind: "need" }],
      accounts: [{ id: "a", name: "Savings", type: "cash", balance: 2500 }],
    });
    const ef = emergencyFund(p);
    expect(ef.targetMonths).toBe(7);
    expect(ef.target).toBe(7000);
    expect(ef.monthsCovered).toBe(2.5);
    expect(ef.gap).toBe(4500);
  });
});

describe("debt payoff", () => {
  const debts = [
    { id: "a", name: "Card", balance: 5000, apr: 24, minPayment: 100 },
    { id: "b", name: "Small loan", balance: 1000, apr: 5, minPayment: 50 },
  ];

  it("avalanche never pays more interest than snowball", () => {
    const av = planDebtPayoff(debts, 300, "avalanche");
    const sb = planDebtPayoff(debts, 300, "snowball");
    expect(av.totalInterest).toBeLessThanOrEqual(sb.totalInterest);
    expect(av.payoffOrder[0].id).toBe("a");
    expect(sb.payoffOrder[0].id).toBe("b");
    expect(av.balances.at(-1)).toBe(0);
  });

  it("matches the closed-form amortization for a single loan", () => {
    // $10,000 at 6% with $193.33/mo amortizes in 60 months.
    const plan = planDebtPayoff([{ id: "x", name: "Loan", balance: 10000, apr: 6, minPayment: 193.33 }], 0, "avalanche");
    expect(plan.months).toBe(60);
    expect(plan.totalInterest).toBeCloseTo(1599.8, 0);
  });

  it("flags debts whose payment doesn't cover interest", () => {
    const plan = planDebtPayoff([{ id: "x", name: "Card", balance: 10000, apr: 30, minPayment: 100 }], 0, "avalanche");
    expect(plan.neverPaysOff).toBe(true);
    expect(plan.months).toBe(Infinity);
  });
});

describe("retirement math", () => {
  it("futureValue and requiredMonthly are inverses", () => {
    const fv = futureValue(10000, 500, 0.05, 30);
    expect(requiredMonthly(10000, fv, 0.05, 30)).toBeCloseTo(500, 6);
    expect(futureValue(1000, 100, 0, 1)).toBe(2200);
  });

  it("counts employer match only up to what the employee contributes", () => {
    const p = sampleProfile();
    p.retirement.contributionPct = 3;
    p.retirement.employerMatchPct = 5;
    const rp = retirementProjection(p);
    expect(rp.employerMonthly).toBeCloseTo((88000 * 0.03) / 12);
    expect(rp.targetNestEgg).toBe((60000 - 22000) / 0.04);
  });
});

describe("goals", () => {
  it("computes monthly saving needed", () => {
    const [g] = goalPlans(
      [{ id: "g", name: "Trip", target: 3000, saved: 600, targetDate: "2027-12-01" }],
      new Date("2026-12-01T00:00:00"),
    );
    expect(g.monthsLeft).toBe(12);
    expect(g.monthlyNeeded).toBe(200);
    expect(g.progress).toBeCloseTo(0.2);
  });
});

describe("advise", () => {
  it("prioritizes negative cash flow above everything", () => {
    const p = profile({
      income: { monthlyNet: 2000, grossAnnual: 30000 },
      expenses: [
        { id: "1", name: "Rent", monthly: 1800, kind: "need" },
        { id: "2", name: "Fun", monthly: 400, kind: "want" },
      ],
    });
    const a = advise(p);
    expect(a.recommendations[0].id).toBe("negative-cash-flow");
    expect(a.recommendations[0].priority).toBe("critical");
  });

  it("produces the expected plan for the sample profile", () => {
    const a = advise(sampleProfile());
    const ids = a.recommendations.map((r) => r.id);
    expect(ids).toContain("employer-match");
    expect(ids).toContain("high-interest-debt");
    expect(ids.indexOf("employer-match")).toBeLessThan(ids.indexOf("full-emergency"));
    expect(a.score).toBeGreaterThan(0);
    expect(a.score).toBeLessThanOrEqual(100);
    expect(a.netWorth).toBe(2400 + 4100 + 31000 - 4800 - 11200 - 18500);
  });

  it("asks for income on an empty profile", () => {
    const a = advise(emptyProfile());
    expect(a.recommendations[0].id).toBe("add-income");
    expect(a.score).toBe(0);
  });
});

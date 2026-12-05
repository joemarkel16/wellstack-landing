import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { employerMatchPct, logFound, matchTiers, moneyFound } from "./moneyFound";
import { firstJobProfile, type Profile } from "./types";

const TODAY = "2026-12-05";
const missed = (p: Profile) => {
  const t = matchTiers(p);
  const full = t.reduce((m, x) => Math.max(m, x.upToPct), 0);
  return ((employerMatchPct(t, full) - employerMatchPct(t, p.retirement.contributionPct)) / 100) * p.income.grossAnnual;
};
const amt = (p: Profile, key: string) => moneyFound(p, TODAY).open.find((o) => o.key === key)?.amount ?? 0;

describe("F11 student-loan match", () => {
  it("asks first, and counts nothing until the plan is known to offer it", () => {
    const p = firstJobProfile();
    const mf = moneyFound(p, TODAY);
    expect(mf.questions.some((q) => q.code === "F11")).toBe(true);
    expect(amt(p, "F11")).toBe(0);
    expect(amt(p, "F1")).toBe(1860);
    p.benefits.studentLoanMatch = "no";
    expect(moneyFound(p, TODAY).questions.some((q) => q.code === "F11")).toBe(false);
    expect(amt(p, "F1")).toBe(1860);
  });

  it("moves the missed match to the loan route without double counting", () => {
    const p = firstJobProfile(); // 2% of a 5% match; $232/mo loan minimum = 4.5% of $62k
    p.benefits.studentLoanMatch = "yes";
    expect(amt(p, "F11")).toBe(1860);
    expect(amt(p, "F1")).toBe(0);
    expect(moneyFound(p, TODAY).totals.waitingYearly).toBe(moneyFound(firstJobProfile(), TODAY).totals.waitingYearly);
  });

  it("splits when loan payments cover only part of the gap", () => {
    const p = firstJobProfile();
    p.benefits.studentLoanMatch = "yes";
    p.debts = p.debts.map((d) => (d.kind === "student" ? { ...d, minPayment: 103.33 } : d)); // ~2% of pay
    expect(amt(p, "F11")).toBe(1240);
    expect(amt(p, "F1")).toBe(620);
    const f1 = moneyFound(p, TODAY).open.find((o) => o.key === "F1")!;
    expect(f1.steps[1]).toBe("Change it from 2% to 3% of pay.");
  });

  it("is confirmed by enrolling, and the match counts as captured", () => {
    const p = firstJobProfile();
    p.benefits.studentLoanMatch = "yes";
    const o = moneyFound(p, TODAY).open.find((x) => x.key === "F11")!;
    p.found = logFound(p.found, o, "captured", TODAY);
    p.benefits.studentLoanMatchEnrolled = true;
    const mf = moneyFound(p, TODAY);
    expect(mf.open.some((x) => x.key === "F11" || x.key === "F1")).toBe(false);
    expect(mf.captured.find((x) => x.key === "F11")).toMatchObject({ amount: 1860, title: "Enrolled in your student-loan match" });
  });

  it("F1 + F11 never exceed the missed match, for any loan size or contribution", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 6 }), fc.integer({ min: 0, max: 2000 }), fc.boolean(), (c, minPay, enrolled) => {
        const p = firstJobProfile();
        p.retirement.contributionPct = c;
        p.benefits.studentLoanMatch = "yes";
        p.benefits.studentLoanMatchEnrolled = enrolled;
        p.debts = p.debts.map((d) => (d.kind === "student" ? { ...d, minPayment: minPay, balance: minPay ? d.balance : 0 } : d));
        expect(amt(p, "F1") + amt(p, "F11")).toBeLessThanOrEqual(Math.round(missed(p)) + 1);
        if (!enrolled) expect(Math.abs(amt(p, "F1") + amt(p, "F11") - missed(p))).toBeLessThanOrEqual(1);
      }),
      { numRuns: 300 },
    );
  });

  it("points to official repayment tools without valuing them", () => {
    const mf = moneyFound(firstJobProfile(), TODAY);
    const info = mf.info.find((i) => i.key === "loan_plans")!;
    expect(info.amount).toBe(0);
    expect(info.detail).toMatch(/studentaid\.gov/);
  });
});

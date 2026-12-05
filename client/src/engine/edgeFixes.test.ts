import { describe, expect, it } from "vitest";
import { bufferMonths, inputChecks, moneyFound } from "./moneyFound";
import { ownDeferral, planPay } from "./taxMoves";
import { emptyProfile, type Profile } from "./types";

// Fixes from the edge-case practice run (docs/review/AUDIT_EDGE_RUN.md, problems 1–5).
const TODAY = "2026-12-05";
const person = (gross: number, patch: (p: Profile) => void = () => {}) => {
  const p = emptyProfile();
  const net = Math.round((gross * 0.72) / 12);
  p.about.age = 26;
  p.income = { monthlyNet: net, grossAnnual: gross };
  p.expenses = [
    { id: "r", name: "Rent", monthly: Math.round(net * 0.3), kind: "need" },
    { id: "g", name: "Groceries", monthly: Math.round(net * 0.2), kind: "need" },
  ];
  p.benefits = { ...p.benefits, qualifyingChildren: 0, eitcLastYear: "yes", educationPaid: 0 };
  patch(p);
  return p;
};
const code = (p: Profile, c: string) => moneyFound(p, TODAY).open.find((o) => o.code === c);

describe("1: take-home that can't be monthly", () => {
  const p = person(55000, (p) => {
    p.income.monthlyNet = 39600;
    p.debts = [{ id: "c", name: "Card", kind: "card", balance: 5000, apr: 24.99, minPayment: 150 }];
    p.retirement = { ...p.retirement, contributionPct: 0, matchTiers: [{ rate: 1, upToPct: 5 }] };
  });
  it("asks first and shows no moves until it's checked", () => {
    const mf = moneyFound(p, TODAY);
    expect(mf.needsCheck).toBe(true);
    expect(mf.questions[0]).toMatchObject({ code: "F3", ref: "income" });
    expect(mf.open).toHaveLength(0);
  });
  it("shows moves once the number is fixed", () => {
    p.income.monthlyNet = 3300;
    const mf = moneyFound(p, TODAY);
    expect(mf.needsCheck).toBe(false);
    expect(mf.open.some((o) => o.code === "F1")).toBe(true);
  });
  it("leaves normal take-home alone", () => {
    expect(inputChecks(person(55000))).toHaveLength(0);
  });
});

describe("2: pay from more than one job", () => {
  const p = person(60000, (p) => {
    p.retirement = { ...p.retirement, contributionPct: 0, matchTiers: [{ rate: 1, upToPct: 4 }] };
  });
  it("asks how much pay is from the job with the plan", () => {
    const mf = moneyFound(p, TODAY);
    expect(mf.questions.some((q) => q.ref === "plan_pay")).toBe(true);
    expect(code(p, "F1")!.amount).toBe(2400);
  });
  it("sizes the match on that job's pay once answered", () => {
    p.retirement.planPayAnnual = 40000;
    expect(planPay(p)).toBe(40000);
    expect(code(p, "F1")!.amount).toBe(1600);
    expect(moneyFound(p, TODAY).questions.some((q) => q.ref === "plan_pay")).toBe(false);
  });
  it("never uses more than gross pay", () => {
    p.retirement.planPayAnnual = 90000;
    expect(planPay(p)).toBe(60000);
  });
  it("doesn't ask when there's no match in play", () => {
    const q = person(60000).retirement.matchTiers.length;
    expect(q).toBe(0);
    expect(moneyFound(person(60000), TODAY).questions.some((x) => x.ref === "plan_pay")).toBe(false);
  });
});

describe("3: a contribution rate that looks like a typo", () => {
  const p = person(60000, (p) => {
    p.retirement = { ...p.retirement, contributionPct: 50, matchTiers: [{ rate: 1, upToPct: 5 }] };
  });
  it("asks before counting anything", () => {
    const mf = moneyFound(p, TODAY);
    expect(mf.needsCheck).toBe(true);
    expect(mf.questions[0]).toMatchObject({ code: "F1", ref: "rate" });
    expect(mf.open.find((o) => o.code === "F4")).toBeUndefined();
  });
  it("caps contributions at the yearly limit when it's confirmed", () => {
    p.retirement.contributionCheckedPct = 50;
    expect(ownDeferral(p)).toBe(24500);
    expect(moneyFound(p, TODAY).needsCheck).toBe(false);
    // $60k less $24,500 is $35,500: still in the 10% band, on at most $2,000 of contributions.
    expect(code(p, "F4")?.amount ?? 0).toBeLessThanOrEqual(200);
  });
  it("asks again if the rate changes", () => {
    p.retirement.contributionPct = 60;
    expect(inputChecks(p).some((q) => q.ref === "rate")).toBe(true);
  });
});

describe("4: no pay coming in", () => {
  const p = person(0, (p) => {
    p.income = { monthlyNet: 0, grossAnnual: 0 };
    p.expenses = [{ id: "r", name: "Rent", monthly: 1200, kind: "need" }];
    p.accounts = [{ id: "k", name: "Checking", type: "cash", kind: "checking", balance: 3000, apy: 0.01 }];
  });
  it("keeps three months of spending as a buffer", () => {
    expect(bufferMonths(p)).toBe(3);
    expect(code(p, "F2")).toBeUndefined(); // $3,000 is under three months of $1,200
  });
  it("still finds idle cash beyond the runway, and says why the buffer is bigger", () => {
    p.accounts[0].balance = 20000;
    const f2 = code(p, "F2")!;
    expect(f2.steps[0]).toBe("Keep 3 months of spending in checking.");
    expect(f2.assumptions.join(" ")).toContain("no pay is coming in");
  });
  it("finds nothing when a month's cost is unknown", () => {
    p.expenses = [];
    expect(code(p, "F2")).toBeUndefined();
  });
  it("keeps two months when pay varies", () => {
    expect(bufferMonths(person(45000, (p) => (p.about.incomeStability = "variable")))).toBe(2);
    expect(bufferMonths(person(45000))).toBe(1);
  });
});

describe("5: nothing to find", () => {
  it("returns no moves, no questions and no check for a profile in order", () => {
    const p = person(40000, (p) => {
      p.accounts = [{ id: "s", name: "Savings", type: "cash", kind: "savings", balance: 8000, apy: 4.2 }];
    });
    const mf = moneyFound(p, TODAY);
    expect(mf.open).toHaveLength(0);
    expect(mf.questions).toHaveLength(0);
    expect(mf.needsCheck).toBe(false);
  });
});

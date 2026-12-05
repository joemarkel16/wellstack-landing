import { describe, expect, it } from "vitest";
import { proSignals } from "./pro";
import { emptyProfile, sampleProfile, type Profile } from "./types";

const base = (): Profile => {
  const p = emptyProfile();
  p.income = { monthlyNet: 4000, grossAnnual: 65000 };
  p.expenses = [{ id: "r", name: "Rent", monthly: 1500, kind: "need" }];
  return p;
};
const ids = (p: Profile) => proSignals(p).map((s) => s.id);

describe("when to get a pro", () => {
  it("shows nothing for a simple situation", () => {
    expect(proSignals(base())).toEqual([]);
  });
  it("sends someone short each month to a nonprofit counselor, first", () => {
    const p = base();
    p.expenses.push({ id: "x", name: "Other", monthly: 2300, kind: "want" });
    p.debts = [{ id: "c", name: "Card", balance: 6000, apr: 27, minPayment: 300, kind: "card" }];
    p.about.dependents = 1;
    const s = proSignals(p);
    expect(s[0]).toMatchObject({ id: "debt", level: "now", kind: "credit_counselor" });
    expect(s[0].why).toContain("$100 a month more");
    expect(s[0].how.join(" ")).toContain("debt settlement");
  });
  it("flags unsecured debt above half of pay even when the month balances", () => {
    const p = base();
    p.debts = [{ id: "c", name: "Card", balance: 33000, apr: 24, minPayment: 400, kind: "card" }];
    expect(ids(p)).toContain("debt");
    p.debts[0].balance = 30000;
    expect(ids(p)).not.toContain("debt");
  });
  it("says federal student loan help is free", () => {
    const p = base();
    p.debts = [{ id: "s", name: "Loans", balance: 62000, apr: 5.5, minPayment: 300, kind: "student" }];
    const s = proSignals(p).find((x) => x.id === "student")!;
    expect(s.cost).toMatch(/^Free/);
  });
  it("suggests a fee-only planner for a big one-time decision, with vetting questions", () => {
    const p = base();
    p.jobChange = { startedAt: "2026-12-05", leaving: { oldPlanBalance: 58000 }, joining: {}, done: [] };
    const s = proSignals(p).find((x) => x.id === "planner")!;
    expect(s.why).toContain("$58,000");
    expect(s.how.join(" ")).toContain("fiduciary");
    // Moving an old plan is a planner question; a direct rollover alone isn't a reason to hire a preparer.
    expect(ids(p)).not.toContain("tax");
  });
  it("names kinds of professional, never a firm or a product", () => {
    const text = JSON.stringify(proSignals(sampleProfile()));
    expect(text).not.toMatch(/\b(buy|sell|you should)\b/i);
    for (const s of proSignals(sampleProfile())) expect(s.why.length).toBeLessThan(260);
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { logFound, moneyFound } from "./moneyFound";
import { EITC_2026, type QualifyingChildren } from "./reference";
import { eitcAmount, taxFloor } from "./taxMoves";
import { emptyProfile, type Profile } from "./types";

const TODAY = "2026-12-07";
const KIDS: QualifyingChildren[] = [0, 1, 2, 3];
const person = (gross: number, patch: (p: Profile) => void = () => {}) => {
  const p = emptyProfile();
  p.about.age = 30;
  p.income = { grossAnnual: gross, monthlyNet: (gross / 12) * 0.8 };
  patch(p);
  return p;
};
const qs = (p: Profile) => moneyFound(p, TODAY).questions.map((q) => `${q.code}:${q.ref ?? ""}`);
const open = (p: Profile, code: string) => moneyFound(p, TODAY).open.find((o) => o.code === code);

describe("EITC table", () => {
  const t = EITC_2026.value;
  it("the statutory rates reproduce the published 2026 maximums and end points", () => {
    for (const k of KIDS) {
      expect(Math.abs(t.earnedIncomeAmount[k] * t.phaseInRate[k] - t.maxCredit[k])).toBeLessThan(1);
      for (const s of ["married_joint", "other"] as const)
        expect(Math.abs(t.phaseOutStart[s][k] + t.maxCredit[k] / t.phaseOutRate[k] - t.phaseOutEnd[s][k])).toBeLessThan(2);
    }
  });
  it("matches hand-worked figures", () => {
    expect(eitcAmount(1, 20000, 20000, "single")).toBe(4427);
    expect(eitcAmount(1, 30000, 30000, "single")).toBe(Math.floor(4427 - (30000 - 23890) * 0.1598));
    expect(eitcAmount(0, 60000, 60000, "single")).toBe(0);
    expect(eitcAmount(2, 5000, 5000, "head_of_household")).toBe(2000);
  });
  it("never exceeds the maximum, and never rises with income past the phase-out start", () => {
    fc.assert(
      fc.property(fc.constantFrom(...KIDS), fc.constantFrom("single", "married_joint", "head_of_household" as const), fc.integer({ min: 0, max: 90000 }), fc.integer({ min: 0, max: 5000 }), (k, s, inc, more) => {
        const a = eitcAmount(k, inc, inc, s);
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(t.maxCredit[k]);
        const start = t.phaseOutStart[s === "married_joint" ? "married_joint" : "other"][k];
        if (inc >= start) expect(eitcAmount(k, inc + more, inc + more, s)).toBeLessThanOrEqual(a);
      }),
      { numRuns: 400 },
    );
  });
});

describe("Earned Income Tax Credit (F12)", () => {
  it("asks about children, then about last year, before counting anything", () => {
    const p = person(24000);
    expect(qs(p)).toContain("F12:children");
    expect(open(p, "F12")).toBeUndefined();
    p.benefits.qualifyingChildren = 1;
    expect(qs(p)).toContain("F12:last_year");
    expect(open(p, "F12")).toBeUndefined();
    p.benefits.eitcLastYear = "no";
    expect(open(p, "F12")).toMatchObject({ amount: eitcAmount(1, 24000, 24000, "single"), cadence: "one_time" });
  });
  it("counts nothing when last year's return already had it", () => {
    const p = person(24000, (p) => Object.assign(p.benefits, { qualifyingChildren: 1, eitcLastYear: "yes" }));
    expect(open(p, "F12")).toBeUndefined();
    expect(qs(p).some((q) => q.startsWith("F12"))).toBe(false);
  });
  it("asks nothing of people who earn too much for any version of it", () => {
    expect(qs(person(90000)).some((q) => q.startsWith("F12"))).toBe(false);
  });
  it("follows the age rule without children, and skips dependents", () => {
    const young = person(12000, (p) => Object.assign(p.benefits, { qualifyingChildren: 0, eitcLastYear: "no" }));
    young.about.age = 24;
    expect(open(young, "F12")).toBeUndefined();
    young.about.age = 25;
    expect(open(young, "F12")?.amount).toBeGreaterThan(0);
    young.benefits.studentOrDependent = true;
    expect(open(young, "F12")).toBeUndefined();
  });
  it("needs household income from joint filers before counting, and asks for it once", () => {
    const p = person(30000, (p) => (p.benefits.filingStatus = "married_joint"));
    p.benefits.educationPaid = 3000;
    expect(qs(p).filter((q) => q.endsWith(":agi"))).toHaveLength(1);
    expect(open(p, "F12")).toBeUndefined();
  });
  it("uses the higher of income and wages in the phase-out", () => {
    const p = person(24000, (p) => Object.assign(p.benefits, { qualifyingChildren: 1, eitcLastYear: "no", agi: 40000 }));
    expect(open(p, "F12")?.amount).toBe(eitcAmount(1, 24000, 40000, "single"));
    expect(open(p, "F12")!.amount).toBeLessThan(eitcAmount(1, 24000, 24000, "single"));
  });
});

describe("Education credits (F13)", () => {
  it("asks what was paid, then whether it's the first four years", () => {
    const p = person(30000);
    expect(qs(p)).toContain("F13:paid");
    p.benefits.educationPaid = 4000;
    expect(qs(p)).toContain("F13:first_four");
    p.benefits.educationPaid = 0;
    expect(qs(p).some((q) => q.startsWith("F13"))).toBe(false);
  });
  it("values the American Opportunity credit: 40% refundable, the rest capped at tax", () => {
    const p = person(30000, (p) => Object.assign(p.benefits, { educationPaid: 4000, educationFirstFour: true }));
    const tax = taxFloor(p); // (30,000 − 16,100) × 10% = 1,390
    expect(tax).toBe(1390);
    expect(open(p, "F13")).toMatchObject({ amount: 1000 + 1390, title: "Claim the American Opportunity Tax Credit" });
  });
  it("values the Lifetime Learning credit at 20%, non-refundable", () => {
    const p = person(30000, (p) => Object.assign(p.benefits, { educationPaid: 5000, educationFirstFour: false }));
    expect(open(p, "F13")?.amount).toBe(1000);
    const low = person(17000, (p) => Object.assign(p.benefits, { educationPaid: 5000, educationFirstFour: false }));
    expect(open(low, "F13")?.amount).toBe(90); // capped at (17,000 − 16,100) × 10%
  });
  it("phases out between $80,000 and $90,000 for single filers", () => {
    const p = person(85000, (p) => Object.assign(p.benefits, { educationPaid: 4000, educationFirstFour: true }));
    expect(open(p, "F13")?.amount).toBe(1250);
    p.income.grossAnnual = 90000;
    expect(open(p, "F13")).toBeUndefined();
  });
});

describe("credits never count the same tax twice", () => {
  const saverAndStudent = () =>
    person(24000, (p) => {
      p.retirement.otherMonthly = 200; // $2,400 a year to an IRA: Saver's Credit
      Object.assign(p.benefits, { educationPaid: 6000, educationFirstFour: false });
    });
  it("the education credit uses the tax first, the Saver's Credit gets what is left", () => {
    const p = saverAndStudent();
    const tax = taxFloor(p);
    const f13 = open(p, "F13")!;
    const f4 = open(p, "F4");
    expect(f13.amount + (f4?.amount ?? 0)).toBeLessThanOrEqual(Math.ceil(tax));
  });
  it("setting the education credit aside frees the tax for the Saver's Credit", () => {
    const p = saverAndStudent();
    const before = open(p, "F4")?.amount ?? 0;
    p.found = logFound(p.found, open(p, "F13")!, "dismissed", TODAY);
    expect(open(p, "F4")!.amount).toBeGreaterThan(before);
  });
  it("holds for any income, payment and contribution", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: 15000 }), fc.integer({ min: 0, max: 500 }), fc.boolean(), (gross, paid, monthly, four) => {
        const p = person(gross, (p) => {
          p.retirement.otherMonthly = monthly;
          Object.assign(p.benefits, { educationPaid: paid, educationFirstFour: four });
        });
        const mf = moneyFound(p, TODAY);
        const f13 = mf.open.find((o) => o.code === "F13");
        const f4 = mf.open.find((o) => o.code === "F4");
        const refundable = four && f13 ? Math.min(1000, f13.amount) : 0;
        expect((f13?.amount ?? 0) - refundable + (f4?.amount ?? 0)).toBeLessThanOrEqual(Math.ceil(taxFloor(p)) + 1);
      }),
      { numRuns: 300 },
    );
  });
});

describe("withholding", () => {
  it("is explained, never counted", () => {
    const p = person(50000);
    const mf = moneyFound(p, TODAY);
    expect(mf.info.find((i) => i.key === "withholding")?.detail).toContain("irs.gov/individuals/tax-withholding-estimator");
    expect(mf.info.find((i) => i.key === "withholding")?.amount).toBe(0);
  });
});

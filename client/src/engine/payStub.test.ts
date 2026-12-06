import { describe, expect, test } from "vitest";
import { applyStub, readPayStub, saveStub, stubFacts } from "./payStub";
import { moneyFound, rememberOpen } from "./moneyFound";
import { STUB_COLUMNS, STUB_NOT_A_STUB, STUB_OVERTIME, STUB_SIMPLE } from "./fixtures/payStubs";
import { firstJobProfile, sampleProfile } from "./types";

describe("readPayStub", () => {
  test("column layout: period dates give the frequency; asterisks and minus signs are ignored", () => {
    const s = readPayStub(STUB_COLUMNS);
    expect(s.frequency?.value).toBe("biweekly");
    expect(s.frequency?.how).toBe("worked out");
    expect(s.grossPeriod?.value).toBe(2384.62);
    expect(s.grossYtd?.value).toBe(54846.26);
    expect(s.netPeriod?.value).toBe(1795.25);
    expect(s.retirementPeriod?.value).toBe(71.54);
    expect(s.periodEnd?.value).toBe("2026-11-22");
    const f = stubFacts(s);
    expect(f.grossAnnual?.value).toBe(62000);
    expect(f.monthlyNet?.value).toBe(3890);
    expect(f.contributionPct?.value).toBe(3);
    expect(f.hsaOpened).toBeUndefined();
  });

  test("stated frequency and percent; pre-tax and Roth add up; employer lines kept apart", () => {
    const s = readPayStub(STUB_SIMPLE);
    expect(s.frequency).toMatchObject({ value: "semimonthly", how: "read" });
    expect(s.retirementPeriod?.value).toBe(250);
    expect(s.retirementPct).toBeUndefined(); // 6% is only the pre-tax line
    expect(s.employerRetirementPeriod?.value).toBe(156.25);
    expect(s.hsaPeriod?.value).toBe(75);
    expect(s.employerHsaPeriod?.value).toBe(31.25);
    const f = stubFacts(s);
    expect(f.grossAnnual?.value).toBe(75000);
    expect(f.employerHsaAnnual?.value).toBe(750);
    expect(f.hsaOpened?.value).toBe(true);
    // Pre-tax 6% plus Roth 2%: the match counts both.
    expect(f.contributionPct).toMatchObject({ value: 8, how: "worked out" });
  });

  test("overtime is flagged; rate and hours columns are skipped", () => {
    const s = readPayStub(STUB_OVERTIME);
    expect(s.frequency?.value).toBe("weekly");
    expect(s.grossPeriod?.value).toBe(1078);
    expect(s.retirementPeriod?.value).toBe(43.12);
    expect(s.fsaPeriod?.value).toBe(20);
    expect(readPayStub("401(k) 5% 100.00 900.00\nGross pay 2,000.00").retirementPct?.value).toBe(5);
    expect(s.netPeriod?.value).toBe(812.33);
    expect(s.notes.join(" ")).toMatch(/overtime/);
  });

  test("a document that isn't a pay stub yields nothing to save", () => {
    const s = readPayStub(STUB_NOT_A_STUB);
    const f = stubFacts(s);
    expect(s.grossPeriod).toBeUndefined();
    expect(s.netPeriod).toBeUndefined();
    expect(f.grossAnnual).toBeUndefined();
    expect(f.monthlyNet).toBeUndefined();
  });

  test("applyStub changes only what was accepted", () => {
    const p = sampleProfile();
    const f = stubFacts(readPayStub(STUB_SIMPLE));
    const q = applyStub(p, { grossAnnual: f.grossAnnual });
    expect(q.income.grossAnnual).toBe(75000);
    expect(q.income.monthlyNet).toBe(p.income.monthlyNet);
    expect(q.retirement).toEqual(p.retirement);
    expect(q.benefits).toEqual(p.benefits);
  });

  test("a move the stub shows was already done is not counted as captured", () => {
    const today = "2026-12-06";
    let p = firstJobProfile(); // the app's sample numbers, which have the HSA move open
    p = { ...p, found: rememberOpen(p.found, moneyFound(p, today), today) };
    expect(moneyFound(p, today).open.some((o) => o.code === "F5")).toBe(true);
    const capturedBefore = moneyFound(p, today).totals.capturedYearly;
    const f = stubFacts(readPayStub(STUB_SIMPLE));
    const q = saveStub(p, { hsaOpened: f.hsaOpened }, today);
    const after = moneyFound(q, today);
    expect(after.open.some((o) => o.code === "F5")).toBe(false);
    expect(after.captured.some((o) => o.code === "F5")).toBe(false);
    expect(after.totals.capturedYearly).toBe(capturedBefore);
    // Without saveStub's clean-up, the plain update would have counted it.
    const naive = moneyFound(applyStub(p, { hsaOpened: f.hsaOpened }), today);
    expect(naive.captured.some((o) => o.code === "F5")).toBe(true);
  });
});

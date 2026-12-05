import { describe, expect, it } from "vitest";
import { applyNewJob, jobChangeChecklist, jobChangeOpportunities, startJobChange, VESTING_WINDOW_DAYS } from "./jobChange";
import { logFound, moneyFound, rememberOpen } from "./moneyFound";
import { emptyProfile, type JobChange, type Profile } from "./types";

const TODAY = "2026-12-05";

function leaving(l: JobChange["leaving"] = {}, j: JobChange["joining"] = {}): Profile {
  const p = emptyProfile();
  p.income = { monthlyNet: 4200, grossAnnual: 72000 };
  p.retirement = { ...p.retirement, contributionPct: 3, matchTiers: [{ rate: 1, upToPct: 6 }] };
  p.accounts = [{ id: "k", name: "401(k)", type: "retirement", kind: "401k", balance: 18000 }];
  p.jobChange = { ...startJobChange(TODAY), leaving: { employer: "Acme", ...l }, joining: { employer: "Beta", ...j } };
  return p;
}

describe("money at stake when leaving", () => {
  it("finds match that vests soon after the last day", () => {
    const p = leaving({ lastDay: "2026-12-19", vestDate: "2027-01-15", unvestedMatch: 3100 });
    const o = jobChangeOpportunities(p, TODAY);
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ key: "F15:vesting", code: "F15", amount: 3100, cadence: "one_time" });
    expect(o[0].steps.join(" ")).toContain("27 days short");
  });
  it("ignores vesting too far off, already reached, or a last day that has passed", () => {
    const far = new Date(Date.UTC(2026, 11, 19) + (VESTING_WINDOW_DAYS + 1) * 86_400_000).toISOString().slice(0, 10);
    expect(jobChangeOpportunities(leaving({ lastDay: "2026-12-19", vestDate: far, unvestedMatch: 3100 }), TODAY)).toEqual([]);
    expect(jobChangeOpportunities(leaving({ lastDay: "2026-12-19", vestDate: "2026-12-10", unvestedMatch: 3100 }), TODAY)).toEqual([]);
    expect(jobChangeOpportunities(leaving({ lastDay: "2026-12-01", vestDate: "2027-01-15", unvestedMatch: 3100 }), TODAY)).toEqual([]);
  });
  it("finds an FSA balance until the last day", () => {
    expect(jobChangeOpportunities(leaving({ lastDay: "2026-12-19", fsaBalance: 640 }), TODAY)[0]).toMatchObject({ key: "F15:fsa", amount: 640 });
    expect(jobChangeOpportunities(leaving({ lastDay: "2026-12-01", fsaBalance: 640 }), TODAY)).toEqual([]);
  });
  it("counts as one-time money, and moving the last day past the vesting date captures it", () => {
    const p = leaving({ lastDay: "2026-12-19", vestDate: "2027-01-15", unvestedMatch: 3100 });
    const mf = moneyFound(p, TODAY);
    expect(mf.open.find((o) => o.key === "F15:vesting")).toBeTruthy();
    p.found = rememberOpen(p.found, mf, TODAY);
    p.jobChange!.leaving.lastDay = "2027-01-15";
    const after = moneyFound(p, TODAY);
    expect(after.open.some((o) => o.code === "F15")).toBe(false);
    expect(after.captured.find((c) => c.key === "F15:vesting")).toMatchObject({ amount: 3100, cadence: "one_time" });
  });
  it("an FSA marked used stays counted after the last day", () => {
    const p = leaving({ lastDay: "2026-12-19", fsaBalance: 640 });
    p.found = logFound(p.found, { key: "F15:fsa", amount: 640 }, "captured", TODAY);
    expect(moneyFound(p, "2027-01-10").captured.find((c) => c.key === "F15:fsa")).toMatchObject({ amount: 640 });
  });
});

describe("checklist", () => {
  const ids = (p: Profile) => jobChangeChecklist(p).map((i) => i.id);
  it("asks for vesting and FSA until answered", () => {
    expect(ids(leaving())).toEqual(expect.arrayContaining(["vesting", "fsa"]));
    expect(ids(leaving({ unvestedMatch: 0, fsaBalance: 0 }))).not.toContain("vesting");
  });
  it("warns when auto-enrollment is below what the match needs", () => {
    const e = jobChangeChecklist(leaving({}, { matchUpToPct: 6, autoEnrollPct: 3 })).find((i) => i.id === "enroll")!;
    expect(e.detail).toContain("enrolled automatically at 3%");
  });
  it("shows the yearly limit only for people who might reach it", () => {
    expect(ids(leaving())).not.toContain("limit");
    const big = leaving();
    big.retirement.contributionPct = 20;
    big.income.grossAnnual = 130000;
    expect(ids(big)).toContain("limit");
  });
  it("never recommends what to do with the old plan, and warns about cashing out", () => {
    const d = jobChangeChecklist(leaving({ oldPlanBalance: 18000 })).find((i) => i.id === "old-plan")!.detail;
    expect(d).toContain("we don't recommend one");
    expect(d).toContain("10% additional tax");
    expect(d).toContain("$18,000");
  });
  it("tracks done items", () => {
    const p = leaving();
    p.jobChange!.done = ["records"];
    expect(jobChangeChecklist(p).find((i) => i.id === "records")!.done).toBe(true);
    expect(jobChangeChecklist(p).find((i) => i.id === "apply")!.done).toBe(false);
  });
});

describe("switching to the new job", () => {
  it("moves the old plan to its own line and starts the employer questions fresh", () => {
    const p = leaving({}, { salary: 85000, matchRate: 0.5, matchUpToPct: 6, autoEnrollPct: 3, hsaOffered: true });
    p.benefits = { ...p.benefits, employerHsaAnnual: 500, hsaNoEmployerDeposit: false };
    const n = applyNewJob(p, TODAY);
    expect(n.accounts[0].name).toBe("401(k) at Acme");
    expect(n.accounts[0].balance).toBe(18000);
    expect(n.income.grossAnnual).toBe(85000);
    expect(n.retirement).toMatchObject({ contributionPct: 3, matchTiers: [{ rate: 0.5, upToPct: 6 }] });
    expect(n.benefits).toMatchObject({ hsaEligible: true, employerHsaAnnual: 0 });
    expect(n.jobChange!.appliedAt).toBe(TODAY);
    expect(applyNewJob(n, "2026-12-06")).toBe(n);
  });
  it("keeps the old job's captured match counting without mistaking it for the new one", () => {
    const p = leaving({}, { salary: 72000, matchRate: 1, matchUpToPct: 6, autoEnrollPct: 3 });
    p.found = logFound([], { key: "F1", amount: 1080 }, "captured", "2026-03-01");
    const n = applyNewJob(p, TODAY);
    const mf = moneyFound(n, TODAY);
    expect(mf.captured.find((c) => c.key.startsWith("F1:prev-"))).toMatchObject({ amount: 1080 });
    // The new plan's unclaimed match is a new, open move.
    expect(mf.open.find((o) => o.key === "F1")).toBeTruthy();
  });
  it("switching early keeps the old job's money at stake visible until the last day", () => {
    const p = leaving({ lastDay: "2026-12-19", vestDate: "2027-01-15", unvestedMatch: 3100, fsaBalance: 640 }, { employer: "Beta" });
    const n = applyNewJob(p, TODAY);
    expect(jobChangeOpportunities(n, TODAY).map((o) => o.key).sort()).toEqual(["F15:fsa", "F15:vesting"]);
    expect(jobChangeOpportunities(n, "2026-12-20")).toEqual([]);
    // No last day given: an FSA reminder doesn't outlive the switch.
    const noDay = applyNewJob(leaving({ fsaBalance: 640 }, { employer: "Beta" }), TODAY);
    expect(jobChangeOpportunities(noDay, TODAY)).toEqual([]);
  });
  it("survives a vault round trip", async () => {
    const { normalizeProfile } = await import("./types");
    const p = leaving({ fsaBalance: 640 });
    const back = normalizeProfile(JSON.parse(JSON.stringify(p)));
    expect(back.jobChange).toEqual(p.jobChange);
    expect(normalizeProfile({ ...JSON.parse(JSON.stringify(p)), jobChange: { startedAt: TODAY } }).jobChange).toMatchObject({ leaving: {}, joining: {}, done: [] });
  });
});

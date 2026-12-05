import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  confirmedByData,
  employerMatchPct,
  fullMatchContributionPct,
  logFound,
  moneyFound,
  rememberOpen,
} from "./moneyFound";
import { emptyProfile, firstJobProfile, normalizeProfile, type Profile } from "./types";

const TODAY = "2026-12-07";
const base = (patch: (p: Profile) => void = () => {}) => {
  const p = emptyProfile();
  patch(p);
  return p;
};

describe("match formulas", () => {
  const tiered = [
    { rate: 1, upToPct: 3 },
    { rate: 0.5, upToPct: 5 },
  ];
  it("applies tiers cumulatively", () => {
    expect(employerMatchPct(tiered, 0)).toBe(0);
    expect(employerMatchPct(tiered, 2)).toBe(2);
    expect(employerMatchPct(tiered, 4)).toBe(3.5);
    expect(employerMatchPct(tiered, 5)).toBe(4);
    expect(employerMatchPct(tiered, 9)).toBe(4);
    expect(fullMatchContributionPct(tiered)).toBe(5);
  });
  it("handles a 50%-up-to-6% plan", () => {
    expect(employerMatchPct([{ rate: 0.5, upToPct: 6 }], 4)).toBe(2);
  });
});

describe("Money Found on the example member", () => {
  const mf = moneyFound(firstJobProfile(), TODAY);
  it("finds the employer match first", () => {
    expect(mf.open[0]).toMatchObject({ key: "F1", amount: 1860, cadence: "yearly" });
  });
  it("ranks open items by value", () => {
    const amounts = mf.open.map((o) => o.amount);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
  });
  it("counts a cancelled subscription only as captured", () => {
    expect(mf.captured.map((c) => c.code)).toEqual(["F6"]);
    expect(mf.open.some((o) => o.code === "F6")).toBe(false);
  });
  it("reports investment facts without counting them", () => {
    expect(mf.info.map((i) => i.key).sort()).toEqual(["fees", "loan_plans", "uninvested_cash", "withholding"]);
    const without = firstJobProfile();
    without.accounts = without.accounts.map((a) => ({ ...a, holdings: undefined }));
    expect(moneyFound(without, TODAY).totals).toEqual(mf.totals);
  });
  it("never names a product or tells the user to buy or sell", () => {
    const text = JSON.stringify([...mf.open, ...mf.info]).toLowerCase();
    for (const word of ["buy ", "sell ", "index fund", "etf", "vanguard", "fidelity", "schwab"]) expect(text).not.toContain(word);
  });
  it("flags reference data that is unverified", () => {
    expect(mf.warnings.some((w) => w.startsWith("Unverified"))).toBe(true);
  });
});

describe("conservative rules", () => {
  it("asks for an unknown savings rate instead of guessing", () => {
    const p = base((p) => {
      p.income = { monthlyNet: 3000, grossAnnual: 48000 };
      p.accounts = [{ id: "s", name: "Savings", type: "cash", kind: "savings", balance: 20000 }];
    });
    const mf = moneyFound(p, TODAY);
    expect(mf.open.some((o) => o.code === "F2")).toBe(false);
    expect(mf.questions.map((q) => q.code)).toContain("F2");
  });
  it("treats unknown checking interest as 0% and keeps a one-month buffer", () => {
    const p = base((p) => {
      p.income = { monthlyNet: 3000, grossAnnual: 48000 };
      p.accounts = [{ id: "c", name: "Checking", type: "cash", kind: "checking", balance: 13000 }];
    });
    const f2 = moneyFound(p, TODAY).open.find((o) => o.code === "F2")!;
    expect(f2.amount).toBe(Math.round((10000 * 4.2) / 100));
  });
  it("asks for spending before valuing debt payoff", () => {
    const p = base((p) => {
      p.income = { monthlyNet: 3000, grossAnnual: 48000 };
      p.debts = [{ id: "d", name: "Card", balance: 4000, apr: 24, minPayment: 100 }];
    });
    const mf = moneyFound(p, TODAY);
    expect(mf.open.some((o) => o.code === "F3")).toBe(false);
    expect(mf.questions.map((q) => q.code)).toContain("F3");
  });
  it("caps the Saver's Credit at a low estimate of income tax", () => {
    const p = base((p) => {
      p.about.age = 24;
      p.income = { monthlyNet: 1500, grossAnnual: 20000 };
      p.retirement.otherMonthly = 200; // $2,400 a year to an IRA
    });
    const f4 = moneyFound(p, TODAY).open.find((o) => o.code === "F4")!;
    expect(f4.cadence).toBe("one_time");
    expect(f4.amount).toBe(Math.round((20000 - 16100) * 0.1)); // below 50% × $2,000
  });
  it("gives no Saver's Credit to students or dependents", () => {
    const p = base((p) => {
      p.income = { monthlyNet: 1500, grossAnnual: 20000 };
      p.retirement.otherMonthly = 200;
      p.benefits.studentOrDependent = true;
    });
    expect(moneyFound(p, TODAY).open.some((o) => o.code === "F4")).toBe(false);
  });
});

describe("the Money Found log", () => {
  it("moves an item from waiting to captured when the user marks it done", () => {
    const p = firstJobProfile();
    const before = moneyFound(p, TODAY);
    const f1 = before.open.find((o) => o.key === "F1")!;
    p.found = logFound(p.found, f1, "captured", TODAY);
    const after = moneyFound(p, TODAY);
    expect(after.totals.capturedYearly).toBe(before.totals.capturedYearly + 1860);
    expect(after.totals.waitingYearly).toBe(before.totals.waitingYearly - 1860);
    expect(after.totals.foundYearly).toBe(before.totals.foundYearly);
  });
  it("confirms the match from the data when the contribution goes up", () => {
    const p = firstJobProfile();
    p.found = rememberOpen(p.found, moneyFound(p, TODAY), TODAY);
    p.retirement.contributionPct = 5;
    expect(confirmedByData("F1", p)).toBe(true);
    const mf = moneyFound(p, TODAY);
    expect(mf.captured.find((c) => c.key === "F1")?.amount).toBe(1860);
  });
  it("does not call it captured when an item vanishes for another reason", () => {
    const p = firstJobProfile();
    p.found = rememberOpen(p.found, moneyFound(p, TODAY), TODAY);
    p.accounts = p.accounts.filter((a) => a.type !== "cash"); // cash spent, not moved
    const mf = moneyFound(p, TODAY);
    expect(mf.captured.some((c) => c.key === "F2")).toBe(false);
  });
  it("keeps dismissed items out of every total", () => {
    const p = firstJobProfile();
    const f1 = moneyFound(p, TODAY).open[0];
    p.found = logFound(p.found, f1, "dismissed", TODAY);
    const mf = moneyFound(p, TODAY);
    expect(mf.open.some((o) => o.key === "F1")).toBe(false);
    expect(mf.dismissed.map((d) => d.key)).toEqual(["F1"]);
    expect(mf.totals.foundYearly).toBe(moneyFound(firstJobProfile(), TODAY).totals.foundYearly - 1860);
  });
  it("stops counting a captured yearly item after 12 months", () => {
    const p = firstJobProfile();
    expect(moneyFound(p, "2027-07-13").captured.some((c) => c.code === "F6")).toBe(true);
    expect(moneyFound(p, "2027-07-15").captured.some((c) => c.code === "F6")).toBe(false);
  });
});

describe("properties", () => {
  const arb = fc.record({
    salary: fc.integer({ min: 0, max: 400_000 }),
    contrib: fc.integer({ min: 0, max: 15 }),
    match: fc.integer({ min: 0, max: 8 }),
    cash: fc.integer({ min: 0, max: 100_000 }),
    apy: fc.double({ min: 0, max: 6, noNaN: true }),
    card: fc.integer({ min: 0, max: 30_000 }),
    apr: fc.double({ min: 0, max: 35, noNaN: true }),
    spend: fc.integer({ min: 0, max: 8000 }),
  });
  type Inputs = typeof arb extends fc.Arbitrary<infer T> ? T : never;
  const build = (x: Inputs) =>
    base((p) => {
      p.income = { grossAnnual: x.salary, monthlyNet: (x.salary / 12) * 0.75 };
      p.retirement.contributionPct = x.contrib;
      p.retirement.employerMatchPct = x.match;
      p.accounts = [{ id: "c", name: "Savings", type: "cash", kind: "savings", balance: x.cash, apy: x.apy }];
      p.debts = x.card ? [{ id: "d", name: "Card", balance: x.card, apr: x.apr, minPayment: 0 }] : [];
      p.expenses = x.spend ? [{ id: "e", name: "Rent", monthly: x.spend, kind: "need" }] : [];
    });

  it("found = captured + waiting, every amount is non-negative, and open is ranked", () => {
    fc.assert(
      fc.property(arb, (x) => {
        const mf = moneyFound(build(x), TODAY);
        expect(mf.totals.foundYearly).toBe(mf.totals.capturedYearly + mf.totals.waitingYearly);
        for (const o of [...mf.open, ...mf.captured]) expect(o.amount).toBeGreaterThanOrEqual(0);
        // Ranked by amount, with held moves after the rest.
        const held = mf.open.map((o) => !!o.held);
        expect(held).toEqual([...held].sort((p, q) => Number(p) - Number(q)));
        for (const group of [false, true]) {
          const a = mf.open.filter((o) => !!o.held === group).map((o) => o.amount);
          expect(a).toEqual([...a].sort((p, q) => q - p));
        }
      }),
      { numRuns: 300 },
    );
  });
  it("the match found never exceeds the whole match", () => {
    fc.assert(
      fc.property(arb, (x) => {
        const f1 = moneyFound(build(x), TODAY).open.find((o) => o.code === "F1");
        if (f1) expect(f1.amount).toBeLessThanOrEqual(Math.round((x.match / 100) * x.salary));
      }),
      { numRuns: 300 },
    );
  });
  it("debt interest saved never exceeds a year of interest on the balance", () => {
    fc.assert(
      fc.property(arb, (x) => {
        const f3 = moneyFound(build(x), TODAY).open.find((o) => o.code === "F3");
        if (f3) expect(f3.amount).toBeLessThanOrEqual(Math.ceil(x.card * (Math.pow(1 + x.apr / 1200, 12) - 1)) + 1);
      }),
      { numRuns: 300 },
    );
  });
});

describe("older vaults", () => {
  it("gain the new fields with safe defaults", () => {
    const old = { ...emptyProfile() } as Partial<Profile>;
    delete old.benefits;
    delete old.recurring;
    delete old.found;
    delete old.history;
    const r = { ...old.retirement! } as Partial<Profile["retirement"]>;
    delete r.matchTiers;
    const p = normalizeProfile({ ...old, retirement: r } as Profile);
    expect(p.benefits.filingStatus).toBe("single");
    expect(p.found).toEqual([]);
    expect(p.history).toEqual([]);
    expect(p.retirement.matchTiers).toEqual([]);
    expect(() => moneyFound(p, TODAY)).not.toThrow();
  });
});

describe("idle cash floor", () => {
  it("doesn't offer a move worth less than $25 a year", async () => {
    const { emptyProfile } = await import("./types");
    const { F2_MIN_YEARLY } = await import("./moneyFound");
    const p = emptyProfile();
    p.income = { monthlyNet: 3000, grossAnnual: 50000 };
    p.expenses = [{ id: "r", name: "Rent", monthly: 2000, kind: "need" }];
    p.accounts = [{ id: "c", name: "Checking", type: "cash", kind: "checking", balance: 2400, apy: 0 }];
    expect(moneyFound(p, "2026-12-05").open.some((o) => o.code === "F2")).toBe(false);
    p.accounts[0].balance = 2000 + Math.ceil((F2_MIN_YEARLY / 3) * 100);
    expect(moneyFound(p, "2026-12-05").open.find((o) => o.code === "F2")!.amount).toBeGreaterThanOrEqual(F2_MIN_YEARLY);
  });
});

describe("when the month doesn't balance", () => {
  const short = async () => {
    const { emptyProfile } = await import("./types");
    const p = emptyProfile();
    p.income = { monthlyNet: 3000, grossAnnual: 50000 };
    p.expenses = [{ id: "r", name: "Rent", monthly: 3000, kind: "need" }];
    p.debts = [{ id: "c", name: "Card", kind: "card", balance: 4000, apr: 26, minPayment: 120 }];
    p.retirement = { ...p.retirement, contributionPct: 2, matchTiers: [{ rate: 1, upToPct: 5 }] };
    return p;
  };
  it("keeps the match on the list but never leads with it", async () => {
    const p = await short();
    const mf = moneyFound(p, "2026-12-05");
    const f1 = mf.open.find((o) => o.code === "F1")!;
    expect(f1.held).toContain("$120 a month more than you take home");
    expect(f1.held).toContain("up to $125 a month");
    expect(f1.amount).toBe(1500);
    expect(mf.open[mf.open.length - 1].code).toBe("F1");
    expect(mf.open.filter((o) => !o.held)[0]?.code).not.toBe("F1");
  });
  it("leads with it again once the month balances", async () => {
    const p = await short();
    p.expenses[0].monthly = 2500;
    expect(moneyFound(p, "2026-12-05").open.find((o) => o.code === "F1")!.held).toBeUndefined();
  });
});

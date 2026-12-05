import { describe, expect, it } from "vitest";
import { FUNDS, fundsByCategory, ownFees, stageOf, targetDateYear } from "./invest";
import { sampleProfile } from "./types";
import type { Profile } from "./types";

const TODAY = new Date(2026, 11, 5);

describe("investing preview", () => {
  it("rounds the retirement year to the nearest target-date vintage", () => {
    expect(targetDateYear({ about: { age: 25, retirementAge: 65, dependents: 0, incomeStability: "stable" } }, TODAY)).toEqual({ year: 2065, retireYear: 2066 });
    expect(targetDateYear({ about: { age: 33, retirementAge: 67, dependents: 0, incomeStability: "stable" } }, TODAY)).toEqual({ year: 2060, retireYear: 2060 });
    expect(targetDateYear({ about: { age: 70, retirementAge: 65, dependents: 0, incomeStability: "stable" } }, TODAY).retireYear).toBe(2026);
  });

  it("shows everyone the same funds; age changes only the order of categories", () => {
    const sets = [22, 35, 45, 60].map((age) =>
      fundsByCategory(age)
        .flatMap((c) => c.funds.map((f) => f.ticker))
        .sort(),
    );
    for (const s of sets) expect(s).toEqual(FUNDS.map((f) => f.ticker).sort());
    expect(fundsByCategory(22)[0].category).toBe("us");
    expect(fundsByCategory(60)[0].category).toBe("bonds");
    expect([29, 30, 49, 50].map(stageOf)).toEqual(["early", "building", "mid", "near"]);
  });

  it("states the yearly cost of the user's own funds", () => {
    const p: Profile = sampleProfile();
    p.accounts = [
      { id: "a", name: "401(k)", type: "retirement", balance: 20000, holdings: { stockPct: 90, bondPct: 10, cashPct: 0, expenseRatioPct: 0.6, uninvestedCash: 0 } },
      { id: "b", name: "Checking", type: "cash", balance: 3000 },
      { id: "c", name: "IRA", type: "retirement", balance: 5000 },
    ];
    const f = ownFees(p);
    expect(f.accounts).toHaveLength(1);
    expect(f.accounts[0]).toMatchObject({ yearlyCost: 120, yearlyCostAtLow: 20 });
    expect(f.total).toBe(120);
  });
});

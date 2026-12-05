import { describe, expect, it } from "vitest";
import { planKey, stateKey } from "./forgotten";
import { logFound, moneyFound } from "./moneyFound";
import { emptyProfile, normalizeProfile, type Profile } from "./types";

const TODAY = "2026-12-05";
const base = (): Profile => emptyProfile();

describe("F7 forgotten money", () => {
  it("counts nothing before a search, and lists the search instead", () => {
    const p = base();
    p.forgotten.places.push({ code: "OH" });
    p.forgotten.employers.push({ id: "e1", name: "Acme" });
    const mf = moneyFound(p, TODAY);
    expect(mf.open.filter((o) => o.code === "F7")).toHaveLength(0);
    expect(mf.totals.foundOneTime).toBe(0);
    expect(mf.searches.map((s) => s.kind)).toEqual(["state", "plan"]);
  });

  it("a search with nothing found clears the to-do until a year has passed", () => {
    const p = base();
    p.forgotten.places.push({ code: "OH", searchedAt: "2026-06-01", found: 0 });
    expect(moneyFound(p, TODAY).searches).toHaveLength(0);
    expect(moneyFound(p, "2027-06-05").searches[0]).toMatchObject({ ref: "OH", reason: "stale" });
  });

  it("a found amount is one-time money, open until claimed, then captured once", () => {
    const p = base();
    p.forgotten.places.push({ code: "OH", searchedAt: "2026-12-01", found: 212.4 });
    let mf = moneyFound(p, TODAY);
    const o = mf.open.find((x) => x.code === "F7")!;
    expect(o).toMatchObject({ amount: 212, cadence: "one_time", key: stateKey("OH", "2026-12-01") });
    expect(mf.totals.waitingYearly).toBe(0); // one-time money never inflates the yearly figure
    expect(mf.totals.foundOneTime).toBe(212);
    expect(mf.searches).toHaveLength(0);

    p.found = logFound(p.found, o, "captured", TODAY);
    mf = moneyFound(p, TODAY);
    expect(mf.captured.find((c) => c.key === o.key)?.title).toBe("Claimed $212 from Ohio");
    expect(mf.totals.capturedOneTime).toBe(212);
  });

  it("searching the same state again later is a new item; the old claim still counts", () => {
    const p = base();
    p.forgotten.places.push({ code: "OH", searchedAt: "2025-11-01", found: 100 });
    const first = moneyFound(p, "2025-11-02").open[0];
    p.found = logFound(p.found, first, "captured", "2025-11-20");
    expect(moneyFound(p, TODAY).searches[0]).toMatchObject({ ref: "OH", reason: "stale" });
    p.forgotten.places[0] = { code: "OH", searchedAt: TODAY, found: 40 };
    const mf = moneyFound(p, TODAY);
    expect(mf.open.map((o) => o.amount)).toEqual([40]);
    expect(mf.captured.some((c) => c.key === first.key && c.amount === 100)).toBe(true);
  });

  it("an old plan balance is found once and never recommends a rollover", () => {
    const p = base();
    p.forgotten.employers.push({ id: "e1", name: "Acme", searchedAt: TODAY, found: 3100 });
    const o = moneyFound(p, TODAY).open.find((x) => x.key === planKey("e1"))!;
    expect(o.amount).toBe(3100);
    expect(o.steps.join(" ")).toMatch(/we don't recommend one/);
    expect(o.steps.join(" ")).not.toMatch(/you should roll/i);
    p.forgotten.employers[0] = { id: "e1", name: "Acme", searchedAt: TODAY, found: 0 };
    expect(moneyFound(p, TODAY).searches).toHaveLength(0); // searched, nothing there: done
  });

  it("ignores nonsense amounts and old vaults without the field", () => {
    const p = base();
    p.forgotten.places.push({ code: "OH", searchedAt: TODAY, found: Number.NaN }, { code: "PA", searchedAt: TODAY, found: -5 });
    expect(moneyFound(p, TODAY).open).toHaveLength(0);
    const old = { ...base() } as Partial<Profile>;
    delete old.forgotten;
    expect(normalizeProfile(old as Profile).forgotten).toEqual({ places: [], employers: [] });
  });

  it("flags its unverified sources only when the feature is in use", () => {
    const p = base();
    const unverified = (q: Profile) => moneyFound(q, TODAY).warnings.some((w) => /NAUPA/.test(w));
    expect(unverified(p)).toBe(false);
    p.forgotten.places.push({ code: "OH" });
    expect(unverified(p)).toBe(true);
  });
});

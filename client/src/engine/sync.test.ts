import { describe, expect, it } from "vitest";
import { moneyFound } from "./moneyFound";
import { dropLink, mergeSync, type SyncPayload } from "./sync";
import { emptyProfile, firstJobProfile } from "./types";

let n = 0;
const ids = () => `id${++n}`;

const workplace = (contributionPct = 2, balance = 6200): SyncPayload => ({
  linkId: "L1",
  institution: "Sandbox Workplace Retirement",
  provider: "sandbox",
  fetchedAt: "2026-12-05T10:00:00.000Z",
  accounts: [
    {
      externalId: "401k", name: "Workplace 401(k)", type: "retirement", kind: "401k", balance, contributionPct,
      holdings: { stockPct: 90, bondPct: 10, cashPct: 0, expenseRatioPct: 0.65, uninvestedCash: 0 },
    },
  ],
  debts: [],
});

const card: SyncPayload = {
  linkId: "L2", institution: "Card", provider: "sandbox", fetchedAt: "2026-12-05T10:00:00.000Z", accounts: [],
  debts: [{ externalId: "visa", name: "Visa", kind: "card", balance: 3200, apr: 26.99, minPayment: 96 }],
};

describe("mergeSync", () => {
  it("adds linked accounts with their source, and is idempotent", () => {
    const once = mergeSync(emptyProfile(), workplace(), ids);
    expect(once.accounts).toHaveLength(1);
    expect(once.accounts[0].source).toMatchObject({ provider: "sandbox", linkId: "L1", externalId: "401k" });
    const twice = mergeSync(once, workplace(), ids);
    expect(twice.accounts).toEqual(once.accounts);
  });
  it("keeps the id and the user's own name on refresh", () => {
    const p = mergeSync(emptyProfile(), workplace(), ids);
    p.accounts[0].name = "My 401k";
    const q = mergeSync(p, workplace(2, 6500), ids);
    expect(q.accounts[0]).toMatchObject({ id: p.accounts[0].id, name: "My 401k", balance: 6500 });
  });
  it("never touches manual items or other links", () => {
    const p = emptyProfile();
    p.accounts.push({ id: "m", name: "Cash jar", type: "cash", balance: 50 });
    const q = mergeSync(mergeSync(p, card, ids), workplace(), ids);
    expect(q.accounts.map((a) => a.name)).toEqual(["Cash jar", "Workplace 401(k)"]);
    expect(q.debts).toHaveLength(1);
    const r = dropLink(q, "L1");
    expect(r.accounts.map((a) => a.name)).toEqual(["Cash jar"]);
    expect(r.debts).toHaveLength(1);
  });
  it("adopts a matching hand-entered account instead of counting it twice", () => {
    const p = emptyProfile();
    p.accounts.push({ id: "mine", name: "workplace 401(K)", type: "retirement", kind: "401k", balance: 6000 });
    p.accounts.push({ id: "other", name: "Workplace 401(k)", type: "retirement", kind: "roth_ira", balance: 1 });
    const q = mergeSync(p, workplace(), ids);
    expect(q.accounts).toHaveLength(2);
    expect(q.accounts.find((a) => a.id === "mine")).toMatchObject({ balance: 6200, source: { linkId: "L1" } });
    const r = dropLink(q, "L1");
    expect(r.accounts.map((a) => a.id)).toEqual(["other"]);
  });
  it("removes items the institution no longer reports", () => {
    const p = mergeSync(emptyProfile(), workplace(), ids);
    const q = mergeSync(p, { ...workplace(), accounts: [] }, ids);
    expect(q.accounts).toHaveLength(0);
  });
  it("drops out-of-range numbers rather than guessing", () => {
    const bad: SyncPayload = { ...card, debts: [{ ...card.debts[0], apr: Number.NaN }, { ...card.debts[0], externalId: "x", balance: -5 }] };
    expect(mergeSync(emptyProfile(), bad, ids).debts).toHaveLength(0);
  });
  it("takes the plan's contribution rate, which confirms the match move in Money Found", () => {
    const p = firstJobProfile();
    const before = moneyFound(p, "2026-12-05");
    expect(before.open.some((o) => o.key === "F1")).toBe(true);
    const q = mergeSync(p, workplace(5), ids);
    expect(q.retirement.contributionPct).toBe(5);
    const after = moneyFound(q, "2026-12-05");
    expect(after.open.some((o) => o.key === "F1")).toBe(false);
  });
  it("records this month's net worth", () => {
    const q = mergeSync(emptyProfile(), card, ids);
    expect(q.history.at(-1)).toEqual({ month: "2026-12", netWorth: -3200 });
  });
});

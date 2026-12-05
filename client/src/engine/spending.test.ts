import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { confirmedByData, logFound, moneyFound } from "./moneyFound";
import { detectRecurring, dropTransactions, merchantKey, mergeTransactions, recurringTotals, summarizeFees, type Transaction } from "./spending";
import { dropLink, mergeSync } from "./sync";
import { emptyProfile, type Profile } from "./types";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const END = Date.UTC(2026, 11, 5);
const START = END - 119 * DAY;

/** 120 days ending 2026-12-05: a small version of the sandbox bank. */
function sample(): Transaction[] {
  const out: Transaction[] = [];
  const add = (ms: number, name: string, amount: number, category?: string) =>
    out.push({ externalId: `${iso(ms)}-${name}`, accountExternalId: "chk", date: iso(ms), amount, name, category });
  for (let ms = START, i = 0; ms <= END; ms += DAY, i++) {
    const dom = new Date(ms).getUTCDate();
    if (i % 14 === 3) add(ms, "Payroll deposit", 1930, "income");
    if (dom === 1) add(ms, "Rent payment", -1250, "housing");
    if (dom === 3) add(ms, "Gym membership", -41, "entertainment");
    if (dom === 8) add(ms, `VIDEO STREAMING *${1000 + i}`, END - ms <= 60 * DAY ? -15.99 : -13.99, "entertainment");
    if (dom === 20) add(ms, "Music streaming", -11.99, "entertainment");
    if (dom === 22) add(ms, "Credit card payment", -300, "transfer");
    if (dom === 28) add(ms, "Monthly maintenance fee", -12, "fee");
    if (i % 7 === 5) add(ms, "Meal kit delivery", -29.99, "food");
    if (i % 4 === 1) add(ms, "Grocery store", -(38 + ((i * 37) % 75)), "food");
    if (i % 3 === 0) add(ms, "Coffee shop", -(4.5 + (i % 4)), "food");
  }
  add(END - 40 * DAY, "Overdraft fee", -35, "fee");
  add(END - 25 * DAY, "Out-of-network ATM fee", -3.5, "fee");
  add(END - 70 * DAY, "Out-of-network ATM fee", -3.5, "fee");
  return out;
}

const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const merged = (p: Profile = emptyProfile(), txns = sample()) => mergeTransactions(p, "L1", txns, "2026-12-05T08:00:00Z", 120, ids());

describe("finding recurring charges", () => {
  const found = detectRecurring(sample());
  const byKey = new Map(found.map((d) => [d.key, d]));
  it("finds monthly and weekly charges", () => {
    expect([...byKey.keys()].sort()).toEqual(["gym membership", "meal kit delivery", "music streaming", "video streaming"]);
    expect(byKey.get("meal kit delivery")).toMatchObject({ cadence: "weekly", amount: 29.99, monthly: Math.round(((29.99 * 52) / 12) * 100) / 100 });
    expect(byKey.get("gym membership")).toMatchObject({ cadence: "monthly", monthly: 41 });
  });
  it("leaves out rent, transfers, pay, fees, and spending that varies or comes too often", () => {
    for (const k of ["rent payment", "credit card payment", "payroll deposit", "monthly maintenance fee", "grocery store", "coffee shop"]) expect(byKey.has(k)).toBe(false);
  });
  it("notices a price rise and keeps the old price", () => {
    const v = byKey.get("video streaming")!;
    expect(v).toMatchObject({ amount: 15.99, previousAmount: 13.99 });
    expect(v.priceRoseAt! >= iso(END - 60 * DAY)).toBe(true);
    expect(byKey.get("gym membership")!.previousAmount).toBeUndefined();
  });
  it("treats store numbers and punctuation as the same merchant", () => {
    expect(merchantKey("VIDEO STREAMING *1234")).toBe(merchantKey("Video Streaming #99"));
  });
  it("needs three charges", () => {
    const two = sample().filter((t) => !(t.name === "Gym membership" && t.date < iso(END - 62 * DAY)));
    expect(detectRecurring(two).some((d) => d.key === "gym membership")).toBe(false);
  });
  it("never fails or invents a negative cost on arbitrary transactions", () => {
    const tx = fc.record({
      day: fc.integer({ min: 0, max: 119 }),
      amount: fc.double({ min: -500, max: 500, noNaN: true }),
      name: fc.constantFrom("A", "B", "C fee", "D"),
      category: fc.constantFrom(undefined, "food", "fee", "transfer"),
    });
    fc.assert(
      fc.property(fc.array(tx, { maxLength: 80 }), (xs) => {
        const txns = xs.map((x, i) => ({ externalId: String(i), accountExternalId: "a", date: iso(START + x.day * DAY), amount: x.amount, name: x.name, category: x.category }));
        for (const d of detectRecurring(txns)) {
          expect(d.monthly).toBeGreaterThan(0);
          expect(d.dates.length).toBeGreaterThanOrEqual(3);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe("fees", () => {
  it("sums each kind of fee", () => {
    const f = summarizeFees(sample(), "L1", "2026-12-05T08:00:00Z", 120);
    const k = Object.fromEntries(f.items.map((i) => [i.kind, i]));
    expect(k.maintenance).toMatchObject({ latestAmount: 12, total: 12 * k.maintenance.count });
    expect(k.overdraft).toMatchObject({ count: 1, total: 35 });
    expect(k.atm).toMatchObject({ count: 2, total: 7 });
  });
  it("values them as a yearly move: monthly fees for a year, one-off fees only as charged", () => {
    const p = merged();
    const f14 = moneyFound(p, "2026-12-07").open.find((o) => o.code === "F14")!;
    expect(f14.amount).toBe(12 * 12 + 35 + 7);
    expect(f14.steps.join(" ")).toContain("overdraft coverage");
  });
  it("is confirmed when two months pass with no fee", () => {
    const quiet = sample().filter((t) => !t.category?.includes("fee") || t.date < iso(END - 61 * DAY));
    const p = merged(emptyProfile(), quiet);
    expect(moneyFound(p, "2026-12-07").open.some((o) => o.code === "F14")).toBe(false);
    expect(confirmedByData("F14", p)).toBe(true);
    expect(confirmedByData("F14", merged())).toBe(false);
  });
});

describe("merging into the vault", () => {
  it("keeps only what it found: no transactions, no grocery stores", () => {
    const text = JSON.stringify(merged());
    expect(text).not.toContain("Grocery store");
    expect(text).not.toContain("Coffee shop");
    expect(text).not.toContain("externalId");
  });
  it("adopts a charge you typed in, and doesn't duplicate on the next sync", () => {
    const p = emptyProfile();
    p.recurring = [{ id: "m", name: "music streaming", monthly: 10, status: "active" }];
    const once = merged(p);
    const twice = merged(once);
    expect(twice.recurring.filter((r) => r.name.toLowerCase() === "music streaming")).toHaveLength(1);
    expect(twice.recurring.find((r) => r.id === "m")).toMatchObject({ monthly: 11.99, source: { linkId: "L1", key: "music streaming" } });
    expect(twice.recurring).toHaveLength(once.recurring.length);
    expect(twice.fees).toHaveLength(1);
  });
  it("flags a cancelled charge that keeps charging, instead of counting it as saved", () => {
    const p = emptyProfile();
    p.recurring = [{ id: "g", name: "Gym membership", monthly: 41, status: "cancelled", cancelledAt: "2026-07-14" }];
    const m = merged(p);
    const gym = m.recurring.find((r) => r.id === "g")!;
    expect(gym.status).toBe("cancelled");
    expect(gym.stillChargingSince! > "2026-07-17").toBe(true);
    const mf = moneyFound(m, "2026-12-07");
    expect(mf.captured.some((c) => c.key === "F6:g")).toBe(false);
    expect(mf.open.find((o) => o.key === "F6:g")).toMatchObject({ amount: 492, title: "Gym membership is still charging you" });
    // The user sorts it out: cancelled again today, and nothing has charged since.
    m.recurring = m.recurring.map((r) => (r.id === "g" ? { ...r, cancelledAt: "2026-12-07", stillChargingSince: undefined } : r));
    m.found = logFound(m.found, { key: "F6:g", amount: 492 }, "captured", "2026-12-07");
    const after = moneyFound(m, "2026-12-07");
    expect(after.open.some((o) => o.key === "F6:g")).toBe(false);
    expect(after.captured.filter((c) => c.key === "F6:g")).toHaveLength(1);
  });
  it("doesn't flag a charge within a few days of cancelling (posting lag)", () => {
    const p = emptyProfile();
    p.recurring = [{ id: "g", name: "Gym membership", monthly: 41, status: "cancelled", cancelledAt: "2026-12-02" }];
    expect(merged(p).recurring.find((r) => r.id === "g")!.stillChargingSince).toBeUndefined();
  });
  it("records a price rise once", () => {
    const v = merged(merged()).recurring.find((r) => r.source?.key === "video streaming")!;
    expect(v).toMatchObject({ monthly: 15.99, previousMonthly: 13.99 });
  });
  it("forgets the link's findings when transactions are turned off, but keeps what you acted on", () => {
    const m = merged();
    m.recurring = m.recurring.map((r) => (r.source?.key === "gym membership" ? { ...r, status: "cancelled", cancelledAt: "2026-12-01" } : r));
    const off = dropTransactions(m, "L1");
    expect(off.fees).toEqual([]);
    expect(off.recurring.map((r) => r.name)).toEqual(["Gym membership"]);
    expect(off.recurring[0].source).toBeUndefined();
  });
  it("arrives through the normal sync, and malformed transactions are dropped", () => {
    const bad = [{ externalId: "x", accountExternalId: "chk", date: "yesterday", amount: -5, name: "Bad" }, { externalId: "y", accountExternalId: "chk", date: "2026-12-01", amount: Number.NaN, name: "Bad" }];
    const p = mergeSync(
      emptyProfile(),
      { linkId: "L1", institution: "Bank", provider: "sandbox", fetchedAt: "2026-12-05T08:00:00Z", accounts: [], debts: [], transactions: [...sample(), ...bad], transactionWindowDays: 120 },
      ids(),
    );
    expect(recurringTotals(p).count).toBe(4);
    expect(JSON.stringify(p)).not.toContain("Bad");
    expect(dropLink(p, "L1").recurring).toEqual([]);
  });
  it("a sync without transactions changes nothing about charges", () => {
    const m = merged();
    const again = mergeSync(m, { linkId: "L1", institution: "Bank", provider: "sandbox", fetchedAt: "2026-12-06T08:00:00Z", accounts: [], debts: [] }, ids());
    expect(again.recurring).toEqual(m.recurring);
    expect(again.fees).toEqual(m.fees);
  });
});

describe("spending estimate", () => {
  it("averages money out over the window, without transfers or pay", () => {
    const txns = sample();
    const out = -txns.filter((t) => t.amount < 0 && t.category !== "transfer").reduce((s, t) => s + t.amount, 0);
    const f = summarizeFees(txns, "L1", "2026-12-05T08:00:00Z", 120);
    expect(f.spendMonthly).toBe(Math.round((out / 120) * (365.25 / 12)));
    expect(f.spendMonthly).toBeGreaterThan(1250); // rent alone is 1,250
  });
  it("is offered only when transactions are shared", async () => {
    const { spendingFromTransactions } = await import("./spending");
    expect(spendingFromTransactions(emptyProfile())).toBeUndefined();
    expect(spendingFromTransactions(merged())).toBeGreaterThan(0);
  });
});

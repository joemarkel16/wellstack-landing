import { daysBetween } from "./reference";
import type { FeeKind, FeeSummary, Profile, Recurring } from "./types";

/**
 * Recurring charges and bank fees, found on the device in transactions the user chose to share
 * for a linked account. Only what is found is kept (merchant, monthly cost, last charge date,
 * fee totals); the transactions themselves are never stored in the vault. Pure.
 */

export interface Transaction {
  externalId: string;
  accountExternalId: string;
  date: string;
  amount: number;
  name: string;
  category?: string;
}

/** Spending that isn't a charge you can cancel: moving your own money, housing, pay. */
const NOT_RECURRING_CHARGES = new Set(["income", "transfer", "housing", "fee"]);
const FEE_NAME = /\b(fee|overdraft|nsf|insufficient funds|service charge)\b/i;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A stable key for a merchant: case, digits and punctuation dropped (store numbers, dates). */
export function merchantKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[0-9#*]+/g, " ")
    .replace(/[^a-z&' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isFee(t: Transaction): boolean {
  return t.amount < 0 && (t.category === "fee" || FEE_NAME.test(t.name));
}

export interface DetectedRecurring {
  key: string;
  name: string;
  cadence: "monthly" | "weekly";
  /** Latest charge, dollars, positive. */
  amount: number;
  monthly: number;
  lastSeen: string;
  dates: string[];
  /** The charge before the price changed, if it rose. */
  previousAmount?: number;
  priceRoseAt?: string;
}

const CADENCES = [
  { cadence: "monthly" as const, min: 25, max: 36, perMonth: 1 },
  { cadence: "weekly" as const, min: 5, max: 9, perMonth: 52 / 12 },
];

/**
 * Charges from the same merchant at a steady rhythm (weekly or monthly, at least three times)
 * and a steady amount (each within 25% of the latest, which allows a price change but not
 * groceries). Housing, transfers, pay and fees are left out.
 */
export function detectRecurring(txns: Transaction[]): DetectedRecurring[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txns) {
    if (!(t.amount < 0) || !Number.isFinite(t.amount) || isFee(t) || (t.category && NOT_RECURRING_CHARGES.has(t.category))) continue;
    const key = merchantKey(t.name);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: DetectedRecurring[] = [];
  for (const [key, list] of groups) {
    if (list.length < 3) continue;
    const ts = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const gaps = ts.slice(1).map((t, i) => daysBetween(ts[i].date, t.date));
    const c = CADENCES.find((c) => gaps.every((g) => g >= c.min && g <= c.max));
    if (!c) continue;
    const amounts = ts.map((t) => -t.amount);
    const latest = amounts[amounts.length - 1];
    if (!amounts.every((a) => Math.abs(a - latest) <= latest * 0.25)) continue;
    const firstAtLatest = amounts.findIndex((_a, i) => amounts.slice(i).every((b) => Math.abs(b - latest) < 0.01));
    const before = firstAtLatest > 0 ? amounts[firstAtLatest - 1] : undefined;
    const rose = before !== undefined && latest - before >= 0.5 && latest > before * 1.02;
    out.push({
      key,
      name: ts[ts.length - 1].name.trim(),
      cadence: c.cadence,
      amount: r2(latest),
      monthly: r2(latest * c.perMonth),
      lastSeen: ts[ts.length - 1].date,
      dates: ts.map((t) => t.date),
      ...(rose ? { previousAmount: r2(before!), priceRoseAt: ts[firstAtLatest].date } : {}),
    });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

function feeKind(name: string): FeeKind {
  if (/overdraft|nsf|insufficient/i.test(name)) return "overdraft";
  if (/\batm\b/i.test(name)) return "atm";
  if (/maintenance|monthly|service charge/i.test(name)) return "maintenance";
  return "other";
}

export function summarizeFees(txns: Transaction[], linkId: string, asOf: string, windowDays: number): FeeSummary {
  const by = new Map<FeeKind, Transaction[]>();
  for (const t of txns.filter(isFee)) by.set(feeKind(t.name), [...(by.get(feeKind(t.name)) ?? []), t]);
  const items = [...by].map(([kind, ts]) => {
    const sorted = [...ts].sort((a, b) => a.date.localeCompare(b.date));
    return {
      kind,
      count: ts.length,
      total: r2(-ts.reduce((s, t) => s + t.amount, 0)),
      latestAmount: r2(-sorted[sorted.length - 1].amount),
      lastDate: sorted[sorted.length - 1].date,
    };
  });
  const out = txns.filter((t) => t.amount < 0 && t.category !== "transfer" && t.category !== "income");
  const spendMonthly = Math.round((-out.reduce((s, t) => s + t.amount, 0) / windowDays) * (365.25 / 12));
  return { linkId, asOf, windowDays, items, ...(out.length ? { spendMonthly } : {}) };
}

/** Spending across every link that shares transactions, for the "what do you spend" question. */
export function spendingFromTransactions(p: Profile): number | undefined {
  const xs = p.fees.map((f) => f.spendMonthly).filter((n): n is number => typeof n === "number" && n > 0);
  return xs.length ? xs.reduce((a, b) => a + b, 0) : undefined;
}

/** Days of grace after a cancellation before a charge counts as "still charging" (posting lag). */
const CANCEL_GRACE_DAYS = 3;

/**
 * Fold one link's transactions into the profile's recurring charges and fee summaries.
 *  - A charge already tracked (from this link, or typed in with the same name) is updated, not
 *    duplicated; a cancelled one that charges again is flagged, never silently reactivated.
 *  - A price rise is recorded with the old price, once.
 *  - Charges that stop appearing are left alone: their last-seen date tells the story.
 */
export function mergeTransactions(p: Profile, linkId: string, txns: Transaction[], asOf: string, windowDays: number, newId: () => string): Profile {
  const recurring: Recurring[] = [...p.recurring];
  for (const d of detectRecurring(txns)) {
    let i = recurring.findIndex((r) => r.source?.linkId === linkId && r.source.key === d.key);
    if (i < 0) i = recurring.findIndex((r) => !r.source && merchantKey(r.name) === d.key);
    const prev = i >= 0 ? recurring[i] : undefined;
    const base: Recurring = prev ?? { id: newId(), name: d.name, monthly: d.monthly, status: "active" };
    const next: Recurring = { ...base, source: { linkId, key: d.key }, cadence: d.cadence, lastSeen: d.lastSeen };
    if (next.status === "active") next.monthly = d.monthly;
    if (d.previousAmount !== undefined && base.priceRoseAt !== d.priceRoseAt) {
      next.previousMonthly = d.cadence === "weekly" ? r2((d.previousAmount * 52) / 12) : d.previousAmount;
      next.priceRoseAt = d.priceRoseAt;
    }
    if (next.status === "cancelled" && next.cancelledAt && !next.stillChargingSince) {
      const after = d.dates.find((x) => daysBetween(next.cancelledAt!, x) > CANCEL_GRACE_DAYS);
      if (after) next.stillChargingSince = after;
    }
    if (i >= 0) recurring[i] = next;
    else recurring.push(next);
  }
  const fees = [...p.fees.filter((f) => f.linkId !== linkId), summarizeFees(txns, linkId, asOf, windowDays)];
  return { ...p, recurring, fees };
}

/**
 * Forget what a link's transactions showed (transactions turned off, or the link removed).
 * Charges the user acted on (cancelled or kept) stay as their own records, without the link.
 */
export function dropTransactions(p: Profile, linkId: string): Profile {
  const recurring = p.recurring
    .filter((r) => r.source?.linkId !== linkId || r.status === "cancelled" || r.keptAt)
    .map((r) => (r.source?.linkId === linkId ? { ...r, source: undefined, stillChargingSince: undefined } : r));
  return { ...p, recurring, fees: p.fees.filter((f) => f.linkId !== linkId) };
}

/** Totals for the review screen: active charges only. */
export function recurringTotals(p: Profile) {
  const active = p.recurring.filter((r) => r.status === "active");
  const monthly = r2(active.reduce((s, r) => s + r.monthly, 0));
  return { count: active.length, monthly, yearly: r2(monthly * 12), stillCharging: p.recurring.filter((r) => r.stillChargingSince) };
}

/** Days since a fee was last charged, per summary; used to confirm F14. */
export function daysSinceLastFee(f: FeeSummary): number | undefined {
  if (!f.items.length) return undefined;
  const last = f.items.map((i) => i.lastDate).sort().pop()!;
  return daysBetween(last, f.asOf.slice(0, 10));
}

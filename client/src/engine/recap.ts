import type { MoneyFound, Opportunity } from "./moneyFound";
import type { Profile } from "./types";
import { addMonths } from "./zeroDay";

/**
 * Monthly recap and year-end receipt. Both only restate what the vault already records:
 * month-end net worth snapshots and the Money Found log. Nothing here estimates or forecasts.
 */

export interface MonthlyRecap {
  month: string;
  netWorth: number;
  /** Change from the previous month's snapshot; undefined when there is no previous month. */
  change?: number;
  /** True only with at least three earlier changes to compare against, and this one beats them all. */
  bestYet: boolean;
  /** Moves marked captured during this month. */
  captured: Opportunity[];
}

/** The most recent completed month with a snapshot, relative to `today` (YYYY-MM-DD). */
export function lastRecapMonth(p: Profile, today: string): string | undefined {
  const current = today.slice(0, 7);
  const months = p.history.map((h) => h.month).filter((m) => m < current).sort();
  return months.at(-1);
}

export function monthlyRecap(p: Profile, mf: MoneyFound, month: string): MonthlyRecap | undefined {
  const byMonth = new Map(p.history.map((h) => [h.month, h.netWorth]));
  const nw = byMonth.get(month);
  if (nw === undefined) return undefined;
  const prev = byMonth.get(addMonths(month, -1));
  const change = prev === undefined ? undefined : nw - prev;
  const earlier: number[] = [];
  for (const h of p.history) {
    if (h.month >= month) continue;
    const before = byMonth.get(addMonths(h.month, -1));
    if (before !== undefined) earlier.push(h.netWorth - before);
  }
  const bestYet = change !== undefined && earlier.length >= 3 && earlier.every((c) => change > c);
  const captured = mf.captured.filter((o) => o.capturedAt?.startsWith(month));
  return { month, netWorth: nw, change, bestYet, captured };
}

export interface YearReceipt {
  year: number;
  /** Captured this year, highest first. */
  lines: Opportunity[];
  yearly: number;
  oneTime: number;
  /** Open items' yearly value: identified, not yet captured. Never added to the total. */
  waiting: number;
}

export function yearReceipt(mf: MoneyFound, year: number): YearReceipt {
  const lines = mf.captured.filter((o) => o.capturedAt?.startsWith(String(year))).sort((a, b) => b.amount - a.amount);
  const sum = (c: Opportunity["cadence"]) => lines.filter((o) => o.cadence === c).reduce((s, o) => s + o.amount, 0);
  return { year, lines, yearly: sum("yearly"), oneTime: sum("one_time"), waiting: mf.totals.waitingYearly };
}

import type { MoneyFound } from "./moneyFound";
import type { NetWorthPoint, Profile } from "./types";

/**
 * Zero Day: the month net worth is projected to reach $0, at the user's own recent pace.
 * A projection of the user's own trend ("you vs. you"), not a forecast of markets or pay.
 *
 * Conservative by construction:
 *  - pace is the MEDIAN month-to-month change over the last six months, so one windfall
 *    month can't pull the date in;
 *  - with fewer than three months of history there is no date, only "not enough history yet";
 *  - "with your open moves" adds only the yearly value of open Money Found items, spread
 *    evenly over the year.
 */

export interface ZeroDay {
  netWorth: number;
  /** Median monthly change, dollars; undefined without enough history. */
  pace?: number;
  status: "reached" | "projected" | "not_at_this_pace" | "need_history";
  /** YYYY-MM, when status is "projected". */
  month?: string;
  monthsAway?: number;
  /** Same projection if every open Money Found item were captured. */
  withMoves?: { pace: number; month: string; monthsAway: number };
}

export const MIN_HISTORY_MONTHS = 3;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function netWorth(p: Profile): number {
  return sum(p.accounts.map((a) => a.balance)) - sum(p.debts.map((d) => d.balance));
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** YYYY-MM plus n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** Monthly changes over the latest unbroken run of months; a gap in history ends the run. */
function changes(history: NetWorthPoint[]): number[] {
  const out: number[] = [];
  for (let i = history.length - 1; i > 0; i--) {
    if (addMonths(history[i - 1].month, 1) !== history[i].month) break;
    out.unshift(history[i].netWorth - history[i - 1].netWorth);
  }
  return out;
}

/** Beyond this, a date means nothing; say "not at this pace" instead. */
export const MAX_MONTHS_AWAY = 360;

export function zeroDay(p: Profile, today: string, mf?: MoneyFound): ZeroDay {
  const nw = netWorth(p);
  if (nw >= 0) return { netWorth: nw, status: "reached" };
  const recent = [...p.history].sort((a, b) => a.month.localeCompare(b.month)).slice(-(6 + 1));
  const deltas = changes(recent);
  if (deltas.length < MIN_HISTORY_MONTHS - 1) return { netWorth: nw, status: "need_history" };
  const pace = median(deltas);
  const from = recent.length ? recent[recent.length - 1].month : monthOf(today);
  const project = (rate: number) => {
    const monthsAway = Math.ceil(-nw / rate);
    return { pace: rate, month: addMonths(from, monthsAway), monthsAway };
  };
  const extra = mf ? mf.totals.waitingYearly / 12 : 0;
  const moved = extra > 0 && pace + extra > 0 ? project(pace + extra) : undefined;
  const withMoves = moved && moved.monthsAway <= MAX_MONTHS_AWAY ? moved : undefined;
  if (pace <= 0 || -nw / pace > MAX_MONTHS_AWAY) return { netWorth: nw, pace, status: "not_at_this_pace", withMoves };
  const base = project(pace);
  return { netWorth: nw, pace, status: "projected", month: base.month, monthsAway: base.monthsAway, withMoves };
}

/** Append or replace this month's snapshot; keeps at most 36 months. */
export function recordSnapshot(history: NetWorthPoint[], month: string, value: number): NetWorthPoint[] {
  const rest = history.filter((h) => h.month !== month);
  return [...rest, { month, netWorth: Math.round(value) }].sort((a, b) => a.month.localeCompare(b.month)).slice(-36);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthName(month: string, short = false): string {
  const [y, m] = month.split("-").map(Number);
  const name = MONTHS[m - 1];
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

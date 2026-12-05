import type { FoundEntry } from "./types";

/**
 * Weekly rhythm, derived only from the Money Found log: a week counts when the user marked a move
 * done or set one aside on purpose. Nothing is inferred, so the streak can't flatter.
 * Weeks start on Monday (ISO). Dates are YYYY-MM-DD.
 */

const DAY = 86_400_000;
const utc = (d: string) => Date.parse(d + "T00:00:00Z");

/** The Monday of the week containing `date`, as YYYY-MM-DD. */
export function weekStart(date: string): string {
  const t = utc(date);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}

export interface Rhythm {
  /** Consecutive acted weeks ending this week (if acted) or last week. */
  streak: number;
  actedThisWeek: boolean;
  /** Oldest first, ending with this week. */
  weeks: { start: string; acted: boolean; current: boolean }[];
}

export function rhythm(found: FoundEntry[], today: string, show = 8): Rhythm {
  const acted = new Set<string>();
  for (const e of found) {
    if (e.status === "captured" && e.capturedAt) acted.add(weekStart(e.capturedAt));
    if (e.status === "dismissed" && e.dismissedAt) acted.add(weekStart(e.dismissedAt));
  }
  const thisWeek = weekStart(today);
  const back = (n: number) => new Date(utc(thisWeek) - n * 7 * DAY).toISOString().slice(0, 10);
  const actedThisWeek = acted.has(thisWeek);
  let streak = 0;
  for (let i = actedThisWeek ? 0 : 1; acted.has(back(i)); i++) streak++;
  const weeks = Array.from({ length: show }, (_, k) => {
    const start = back(show - 1 - k);
    return { start, acted: acted.has(start), current: start === thisWeek };
  });
  return { streak, actedThisWeek, weeks };
}

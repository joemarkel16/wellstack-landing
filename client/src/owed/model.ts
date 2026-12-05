import { useEffect, useMemo } from "react";
import { moneyFound, rememberOpen, type MoneyFound } from "../engine/moneyFound";
import type { Profile } from "../engine/types";
import { monthOf, netWorth, recordSnapshot, zeroDay, type ZeroDay } from "../engine/zeroDay";
import { useVault } from "../state/session";

/** Local calendar date, YYYY-MM-DD (not UTC: "this month" is the user's month). */
export function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface Model {
  profile: Profile;
  today: string;
  mf: MoneyFound;
  zd: ZeroDay;
  update: (fn: (p: Profile) => Profile) => void;
}

export function useModel(): Model {
  const { profile, updateProfile } = useVault();
  const today = todayIso();
  const mf = useMemo(() => moneyFound(profile, today), [profile, today]);
  const zd = useMemo(() => zeroDay(profile, today, mf), [profile, today, mf]);
  return { profile, today, mf, zd, update: updateProfile };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Bookkeeping on open: log newly identified items (so a later change can be recognised as
 * captured) and record this month's net worth. Writes only when something actually changed,
 * so opening the app doesn't create a save on every render.
 */
export function useBookkeeping({ profile, mf, today, update }: Model) {
  useEffect(() => {
    const found = rememberOpen(profile.found, mf, today);
    const hasData = profile.accounts.length + profile.debts.length > 0;
    const history = hasData ? recordSnapshot(profile.history, monthOf(today), netWorth(profile)) : profile.history;
    if (!sameJson(found, profile.found) || !sameJson(history, profile.history)) {
      update((p) => ({ ...p, found, history }));
    }
  }, [profile, mf, today, update]);
}

export const fmt = (n: number, signed = false) => {
  const s = Math.round(Math.abs(n)).toLocaleString("en-US");
  const sign = n < 0 ? "−" : signed && n > 0 ? "+" : "";
  return `${sign}$${s}`;
};

export const firstName = (username: string) => {
  const n = username.split(/[._\-\s@]/)[0] ?? username;
  return n.charAt(0).toUpperCase() + n.slice(1);
};

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? "Evening" : h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
}

export const longDate = (d = new Date()) => d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

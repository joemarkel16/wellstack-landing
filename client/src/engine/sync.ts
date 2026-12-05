import { recordSnapshot, monthOf, netWorth } from "./zeroDay";
import { dropTransactions, mergeTransactions, type Transaction } from "./spending";
import type { Account, Debt, Profile } from "./types";

/** What the server seals for one linked institution (mirrors server/src/aggregator.ts). */
export interface SyncPayload {
  linkId: string;
  institution: string;
  provider: string;
  fetchedAt: string;
  accounts: {
    externalId: string;
    name: string;
    type: Account["type"];
    kind: NonNullable<Account["kind"]>;
    balance: number;
    apy?: number;
    holdings?: Account["holdings"];
    contributionPct?: number;
  }[];
  debts: { externalId: string; name: string; kind: NonNullable<Debt["kind"]>; balance: number; apr: number; minPayment: number }[];
  /** Only when the user turned transactions on for this link. Reduced on the device, never stored. */
  transactions?: Transaction[];
  transactionWindowDays?: number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const validTransaction = (t: Transaction) =>
  !!t && typeof t.name === "string" && t.name.length <= 200 && ISO_DATE.test(t.date) && typeof t.amount === "number" && Number.isFinite(t.amount) && Math.abs(t.amount) < 1e8;

const finite = (n: unknown, lo: number, hi: number): n is number => typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;

/**
 * Merge one institution's synced data into the profile. Pure.
 *
 *  - Items are matched by (linkId, externalId); a match keeps the user's own name if they renamed it
 *    and the item's id, so planner references survive.
 *  - Items of this link that no longer appear are removed (the institution closed them).
 *  - A hand-entered item (no link) with the same kind and name is adopted on first sync rather
 *    than duplicated, so connecting an account you'd typed in doesn't count it twice.
 *  - Other manual items and other links are never touched.
 *  - Out-of-range numbers from a provider are dropped, not clamped: a wrong number is worse than none.
 *  - A workplace plan's contribution rate updates retirement.contributionPct, which is how
 *    Money Found confirms the match move.
 *  - Transactions, when present, are reduced to recurring charges and fee summaries
 *    (spending.ts); the transactions themselves are not kept.
 *  - Records this month's net-worth snapshot.
 */
export function mergeSync(p: Profile, s: SyncPayload, newId: () => string = () => crypto.randomUUID()): Profile {
  const source = (externalId: string) => ({ provider: s.provider, linkId: s.linkId, externalId, syncedAt: s.fetchedAt });
  const mine = <T extends { source?: { linkId?: string; externalId?: string } }>(x: T, ext: string) =>
    x.source?.linkId === s.linkId && x.source?.externalId === ext;

  const norm = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");
  const adoptable = <T extends { name: string; kind?: string; source?: { linkId?: string } }>(xs: T[], name: string, kind: string) =>
    xs.findIndex((x) => !x.source?.linkId && x.kind === kind && norm(x.name) === norm(name));

  const accounts: Account[] = p.accounts.filter((a) => a.source?.linkId !== s.linkId || s.accounts.some((x) => mine(a, x.externalId)));
  let contributionPct: number | undefined;
  for (const x of s.accounts) {
    if (!finite(x.balance, -1e9, 1e10)) continue;
    let prev = accounts.findIndex((a) => mine(a, x.externalId));
    if (prev < 0) prev = adoptable(accounts, x.name, x.kind);
    const next: Account = {
      id: prev >= 0 ? accounts[prev].id : newId(),
      name: prev >= 0 ? accounts[prev].name : x.name,
      type: x.type,
      kind: x.kind,
      balance: Math.round(x.balance * 100) / 100,
      ...(finite(x.apy, 0, 50) ? { apy: x.apy } : prev >= 0 && accounts[prev].apy !== undefined ? { apy: accounts[prev].apy } : {}),
      ...(x.holdings ? { holdings: x.holdings } : {}),
      source: source(x.externalId),
    };
    if (prev >= 0) accounts[prev] = next;
    else accounts.push(next);
    if ((x.kind === "401k" || x.kind === "403b") && finite(x.contributionPct, 0, 100)) contributionPct = x.contributionPct;
  }

  const debts: Debt[] = p.debts.filter((d) => d.source?.linkId !== s.linkId || s.debts.some((x) => mine(d, x.externalId)));
  for (const x of s.debts) {
    if (!finite(x.balance, 0, 1e9) || !finite(x.apr, 0, 100) || !finite(x.minPayment, 0, 1e7)) continue;
    let prev = debts.findIndex((d) => mine(d, x.externalId));
    if (prev < 0) prev = adoptable(debts, x.name, x.kind);
    const next: Debt = {
      id: prev >= 0 ? debts[prev].id : newId(),
      name: prev >= 0 ? debts[prev].name : x.name,
      kind: x.kind,
      balance: Math.round(x.balance * 100) / 100,
      apr: x.apr,
      minPayment: x.minPayment,
      source: source(x.externalId),
    };
    if (prev >= 0) debts[prev] = next;
    else debts.push(next);
  }

  const merged: Profile = {
    ...p,
    accounts,
    debts,
    retirement: contributionPct !== undefined ? { ...p.retirement, contributionPct } : p.retirement,
  };
  const withSpending = Array.isArray(s.transactions)
    ? mergeTransactions(merged, s.linkId, s.transactions.filter(validTransaction), s.fetchedAt, finite(s.transactionWindowDays, 1, 730) ? s.transactionWindowDays : 120, newId)
    : merged;
  return { ...withSpending, history: recordSnapshot(p.history, monthOf(s.fetchedAt), netWorth(merged)) };
}

/** Remove everything a link brought in (on unlink). Manual items stay. */
export function dropLink(p: Profile, linkId: string): Profile {
  const keep = <T extends { source?: { linkId?: string } }>(x: T) => x.source?.linkId !== linkId;
  return dropTransactions({ ...p, accounts: p.accounts.filter(keep), debts: p.debts.filter(keep) }, linkId);
}

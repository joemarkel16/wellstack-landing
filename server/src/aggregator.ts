import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";

/**
 * Account aggregation behind one interface, so a real data provider can replace the sandbox
 * without touching the API or the client. Read-only by design: nothing here can move money.
 *
 * The payload carries only what Money Found and Worth need: balances, rates, minimum
 * payments and holdings summaries. Transactions are a separate, explicit opt-in per link
 * (PRODUCT_SPEC §5): fetched only when the user turned them on for that institution, sealed
 * with the rest, and reduced to recurring charges and fees on the device.
 */

/** Days of transactions fetched: enough to see three monthly charges. */
export const TRANSACTION_WINDOW_DAYS = 120;
/** Upper bound on transactions per fetch, so one link can't bloat a sealed blob. */
export const MAX_TRANSACTIONS = 1500;

export interface SyncedTransaction {
  externalId: string;
  /** The account or card it belongs to. */
  accountExternalId: string;
  date: string; // YYYY-MM-DD
  /** Dollars; negative is money out. */
  amount: number;
  name: string;
  /** Provider category, when the provider gives one. */
  category?: "income" | "transfer" | "housing" | "fee" | "food" | "shopping" | "bills" | "entertainment" | "other";
}

export interface SyncedAccount {
  externalId: string;
  name: string;
  type: "cash" | "investment" | "retirement";
  kind: "checking" | "savings" | "401k" | "403b" | "ira" | "roth_ira" | "brokerage" | "hsa" | "other";
  balance: number;
  apy?: number;
  holdings?: { stockPct: number; bondPct: number; cashPct: number; expenseRatioPct: number; uninvestedCash: number };
  /** Workplace plans only: contribution rate the provider reports, percent of pay. */
  contributionPct?: number;
}

export interface SyncedDebt {
  externalId: string;
  name: string;
  kind: "card" | "student" | "auto" | "mortgage" | "personal" | "other";
  balance: number;
  apr: number;
  minPayment: number;
}

export interface SyncPayload {
  linkId: string;
  institution: string;
  provider: string;
  fetchedAt: string;
  accounts: SyncedAccount[];
  debts: SyncedDebt[];
  /** Present only when the user turned transactions on for this link. */
  transactions?: SyncedTransaction[];
  /** The window the transactions cover, in days. */
  transactionWindowDays?: number;
}

export interface Institution {
  id: string;
  name: string;
  /** What the institution holds, for the picker. */
  offers: ("cash" | "retirement" | "investment" | "debt")[];
}

export interface AggregatorProvider {
  readonly name: string;
  institutions(): Institution[];
  /** Turn the public token from the provider's link flow into a long-lived access token. */
  exchange(publicToken: string): Promise<{ accessToken: string; institution: Institution }>;
  fetch(accessToken: string, opts?: { transactions?: boolean; now?: Date }): Promise<Omit<SyncPayload, "linkId" | "fetchedAt" | "provider">>;
  revoke(accessToken: string): Promise<void>;
}

// ---------- sandbox ----------

const SANDBOX: Record<string, { institution: Institution; accounts: SyncedAccount[]; debts: SyncedDebt[] }> = {
  bank: {
    institution: { id: "bank", name: "Sandbox Bank", offers: ["cash"] },
    accounts: [
      { externalId: "chk", name: "Checking", type: "cash", kind: "checking", balance: 2400, apy: 0.01 },
      { externalId: "sav", name: "Savings", type: "cash", kind: "savings", balance: 6600, apy: 0.4 },
    ],
    debts: [],
  },
  workplace: {
    institution: { id: "workplace", name: "Sandbox Workplace Retirement", offers: ["retirement"] },
    accounts: [
      {
        externalId: "401k", name: "Workplace 401(k)", type: "retirement", kind: "401k", balance: 6200, contributionPct: 2,
        holdings: { stockPct: 90, bondPct: 10, cashPct: 0, expenseRatioPct: 0.65, uninvestedCash: 0 },
      },
    ],
    debts: [],
  },
  brokerage: {
    institution: { id: "brokerage", name: "Sandbox Brokerage", offers: ["retirement", "investment"] },
    accounts: [
      {
        externalId: "roth", name: "Roth IRA", type: "retirement", kind: "roth_ira", balance: 2850,
        holdings: { stockPct: 100, bondPct: 0, cashPct: 0, expenseRatioPct: 0.5, uninvestedCash: 0 },
      },
      {
        externalId: "brk", name: "Brokerage", type: "investment", kind: "brokerage", balance: 1400,
        holdings: { stockPct: 56, bondPct: 0, cashPct: 44, expenseRatioPct: 0.45, uninvestedCash: 620 },
      },
    ],
    debts: [],
  },
  card: {
    institution: { id: "card", name: "Sandbox Card Co.", offers: ["debt"] },
    accounts: [],
    debts: [{ externalId: "visa", name: "Visa card", kind: "card", balance: 3200, apr: 26.99, minPayment: 96 }],
  },
  loans: {
    institution: { id: "loans", name: "Sandbox Student Loans", offers: ["debt"] },
    accounts: [],
    debts: [{ externalId: "loan", name: "Student loan", kind: "student", balance: 21400, apr: 5.5, minPayment: 232 }],
  },
};

type Rule = (day: Date, i: number, now: Date) => { name: string; amount: number; category: SyncedTransaction["category"] } | null;
const dom = (d: Date) => d.getUTCDate();
const daysBefore = (now: Date, d: Date) => Math.round((now.getTime() - d.getTime()) / 86_400_000);
const monthly = (day: number, name: string, amount: number | ((d: Date, now: Date) => number), category: SyncedTransaction["category"]): Rule => (d, _i, now) =>
  dom(d) === day ? { name, amount: typeof amount === "number" ? amount : amount(d, now), category } : null;
const once = (ago: number, name: string, amount: number): Rule => (d, _i, now) => (daysBefore(now, d) === ago ? { name, amount, category: "fee" } : null);

/** Sample transactions, generic merchant names only, laid out relative to the fetch date. */
const SANDBOX_TRANSACTIONS: Record<string, Record<string, Rule[]>> = {
  bank: {
    chk: [
      (_d, i) => (i % 14 === 3 ? { name: "Payroll deposit", amount: 1930, category: "income" } : null),
      monthly(1, "Rent payment", -1250, "housing"),
      monthly(3, "Gym membership", -41, "entertainment"),
      // A price rise two months ago.
      monthly(8, "Video streaming", (d, now) => (daysBefore(now, d) <= 60 ? -15.99 : -13.99), "entertainment"),
      monthly(14, "Cloud storage", -2.99, "bills"),
      monthly(20, "Music streaming", -11.99, "entertainment"),
      monthly(22, "Credit card payment", -300, "transfer"),
      monthly(28, "Monthly maintenance fee", -12, "fee"),
      (_d, i) => (i % 7 === 5 ? { name: "Meal kit delivery", amount: -29.99, category: "food" } : null),
      (_d, i) => (i % 4 === 1 ? { name: "Grocery store", amount: -(38 + ((i * 37) % 75)), category: "food" } : null),
      (_d, i) => (i % 3 === 0 ? { name: "Coffee shop", amount: -(4.5 + (i % 4)), category: "food" } : null),
      once(40, "Overdraft fee", -35),
      once(25, "Out-of-network ATM fee", -3.5),
      once(70, "Out-of-network ATM fee", -3.5),
    ],
  },
  card: {
    visa: [
      monthly(12, "Phone plan", -65, "bills"),
      (_d, i) => (i % 9 === 2 ? { name: "Food delivery", amount: -(18 + ((i * 13) % 25)), category: "food" } : null),
      (_d, i) => (i % 11 === 6 ? { name: "Online shopping", amount: -(22 + ((i * 29) % 90)), category: "shopping" } : null),
    ],
  },
};

function sandboxTransactions(id: string, now: Date): SyncedTransaction[] {
  const accounts = SANDBOX_TRANSACTIONS[id];
  if (!accounts) return [];
  const out: SyncedTransaction[] = [];
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let back = TRANSACTION_WINDOW_DAYS - 1; back >= 0; back--) {
    const d = new Date(today.getTime() - back * 86_400_000);
    const i = Math.floor(d.getTime() / 86_400_000); // stable across fetches
    const date = d.toISOString().slice(0, 10);
    for (const [acct, rules] of Object.entries(accounts))
      for (const rule of rules) {
        const t = rule(d, i, today);
        if (t) out.push({ externalId: `${acct}-${date}-${t.name.toLowerCase().replace(/[^a-z]+/g, "-")}`, accountExternalId: acct, date, ...t });
      }
  }
  return out;
}

/** Deterministic fake institutions for development, demos and tests. Never real data. */
export class SandboxProvider implements AggregatorProvider {
  readonly name = "sandbox";
  private tokens = new Map<string, string>(); // access token → institution id

  institutions() {
    return Object.values(SANDBOX).map((s) => s.institution);
  }
  async exchange(publicToken: string) {
    const id = /^sandbox-public-([a-z]+)$/.exec(publicToken)?.[1];
    const entry = id ? SANDBOX[id] : undefined;
    if (!entry) throw new Error("INVALID_PUBLIC_TOKEN");
    const accessToken = `sandbox-access-${id}-${randomUUID()}`;
    this.tokens.set(accessToken, id!);
    return { accessToken, institution: entry.institution };
  }
  async fetch(accessToken: string, opts: { transactions?: boolean; now?: Date } = {}) {
    const id = /^sandbox-access-([a-z]+)-/.exec(accessToken)?.[1];
    const entry = id ? SANDBOX[id] : undefined;
    if (!entry) throw new Error("INVALID_ACCESS_TOKEN");
    const base = { institution: entry.institution.name, accounts: structuredClone(entry.accounts), debts: structuredClone(entry.debts) };
    if (!opts.transactions) return base;
    return { ...base, transactions: sandboxTransactions(id!, opts.now ?? new Date()).slice(-MAX_TRANSACTIONS), transactionWindowDays: TRANSACTION_WINDOW_DAYS };
  }
  async revoke(accessToken: string) {
    this.tokens.delete(accessToken);
  }
}

// ---------- access tokens at rest ----------

/**
 * Provider access tokens must work without the user present (background sync), so they
 * cannot be end-to-end encrypted. They are encrypted at rest under a server key, which in
 * production comes from a KMS (THREAT_MODEL T8). Format: base64(iv ‖ tag ‖ ciphertext).
 */
export class TokenBox {
  constructor(private key: Buffer) {
    if (key.length !== 32) throw new Error("TokenBox needs a 32-byte key");
  }
  static fromEnv(): TokenBox {
    const raw = process.env.LINK_TOKEN_KEY;
    if (raw) return new TokenBox(Buffer.from(raw, "base64"));
    if (process.env.NODE_ENV === "production") throw new Error("LINK_TOKEN_KEY is required in production");
    return new TokenBox(randomBytes(32)); // development: tokens die with the process
  }
  seal(token: string, aad: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.key, iv);
    c.setAAD(Buffer.from(aad));
    const ct = Buffer.concat([c.update(token, "utf8"), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
  }
  open(boxed: string, aad: string): string {
    const b = Buffer.from(boxed, "base64");
    const d = createDecipheriv("aes-256-gcm", this.key, b.subarray(0, 12));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  }
}

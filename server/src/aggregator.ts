import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";

/**
 * Account aggregation behind one interface, so a real data provider can replace the sandbox
 * without touching the API or the client. Read-only by design: nothing here can move money.
 *
 * The payload carries only what Money Found and Worth need: balances, rates, minimum
 * payments and holdings summaries. Transactions are a separate, explicit opt-in (PRODUCT_SPEC
 * §5) and are not fetched at all yet.
 */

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
  fetch(accessToken: string): Promise<Omit<SyncPayload, "linkId" | "fetchedAt" | "provider">>;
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
  async fetch(accessToken: string) {
    const id = /^sandbox-access-([a-z]+)-/.exec(accessToken)?.[1];
    const entry = id ? SANDBOX[id] : undefined;
    if (!entry) throw new Error("INVALID_ACCESS_TOKEN");
    return { institution: entry.institution.name, accounts: structuredClone(entry.accounts), debts: structuredClone(entry.debts) };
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

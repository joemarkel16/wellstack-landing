/** The user's financial profile. Lives only inside the encrypted vault. */
export interface Profile {
  schema: 1;
  about: {
    age: number;
    retirementAge: number;
    dependents: number;
    incomeStability: "stable" | "variable";
  };
  income: {
    /** Monthly take-home pay after tax and payroll deductions. */
    monthlyNet: number;
    /** Gross annual salary, used for employer-match math. */
    grossAnnual: number;
  };
  expenses: Expense[];
  accounts: Account[];
  debts: Debt[];
  goals: Goal[];
  /** Workplace benefits and tax facts used by Money Found (F4, F5). */
  benefits: Benefits;
  /** Recurring charges, typed in or found in linked transactions (F6). */
  recurring: Recurring[];
  /** Bank fees seen in linked transactions, one summary per link (F14). Never raw transactions. */
  fees: FeeSummary[];
  /** Money Found log: what was identified, captured or dismissed, and when. */
  found: FoundEntry[];
  /** Month-end net worth snapshots, oldest first (for Zero Day and recaps). */
  history: NetWorthPoint[];
  /** Forgotten money (F7): searches for unclaimed property and old workplace plans. */
  forgotten: Forgotten;
  /** A job change in progress (F15 and the checklist), if the user started one. */
  jobChange?: JobChange;
  retirement: {
    /** Percent of gross salary the user contributes to a workplace plan. */
    contributionPct: number;
    /** Employer matches 100% of contributions up to this percent of salary. */
    employerMatchPct: number;
    /**
     * Tiered match formula, when the plan isn't a simple 100% match. Tiers are in order and each
     * `upToPct` is cumulative: "100% of the first 3%, 50% of the next 2%" is
     * [{ rate: 1, upToPct: 3 }, { rate: 0.5, upToPct: 5 }]. Empty = use employerMatchPct.
     */
    matchTiers: MatchTier[];
    /**
     * Yearly pay from the job that offers the plan, when it isn't all of grossAnnual (a second
     * job, side work). Undefined = not asked yet; match maths then uses grossAnnual.
     */
    planPayAnnual?: number;
    /** A contribution rate above 25% the user confirmed is right (so it isn't asked again). */
    contributionCheckedPct?: number;
    /** Additional monthly retirement saving outside the workplace plan (e.g. IRA). */
    otherMonthly: number;
    /** The user's own stock allocation, percent (0–100). Simulated, never recommended. */
    stockPct: number;
    /** Age the money must last to (planning horizon). */
    planToAge: number;
    /** Desired annual retirement spending in today's dollars. */
    desiredAnnualSpend: number;
    /** Expected annual guaranteed income in retirement (pension, social security), today's dollars. */
    guaranteedIncome: number;
  };
  settings: {
    autoLockMinutes: number;
    currency: string;
    /** ISO date the four onboarding questions were finished or skipped. */
    onboardedAt?: string;
  };
}

export interface Expense {
  id: string;
  name: string;
  monthly: number;
  kind: "need" | "want";
}

export type AccountKind =
  | "checking"
  | "savings"
  | "401k"
  | "403b"
  | "ira"
  | "roth_ira"
  | "brokerage"
  | "hsa"
  | "other";

export interface Account {
  id: string;
  name: string;
  type: "cash" | "investment" | "retirement";
  balance: number;
  /** Finer-grained kind; optional for vaults written before it existed. */
  kind?: AccountKind;
  /** Interest the account pays, percent APY (cash accounts). Unknown = undefined. */
  apy?: number;
  /** What an investment or retirement account holds. Shown as information only, never advice. */
  holdings?: Holdings;
  source?: DataSource;
}

export interface Holdings {
  /** Shares of the balance, percent; they need not sum to exactly 100. */
  stockPct: number;
  bondPct: number;
  cashPct: number;
  /** Weighted average fund expense ratio, percent per year. */
  expenseRatioPct: number;
  /** Cash in the account that is not invested, dollars. */
  uninvestedCash: number;
}

/** Where a balance came from. Linked data is read-only and refreshed by sync. */
export interface DataSource {
  provider: "manual" | "sandbox" | string;
  /** Opaque link id from the server, for linked accounts. */
  linkId?: string;
  /** Provider's account id, used to merge refreshed data. */
  externalId?: string;
  /** ISO timestamp of the last successful sync. */
  syncedAt?: string;
}

export interface Debt {
  id: string;
  name: string;
  balance: number;
  /** Annual percentage rate, percent. */
  apr: number;
  minPayment: number;
  kind?: "card" | "student" | "auto" | "mortgage" | "personal" | "other";
  source?: DataSource;
}

export interface MatchTier {
  /** Employer dollars per employee dollar in this tier (1 = 100%, 0.5 = 50%). */
  rate: number;
  /** Upper bound of this tier, cumulative percent of salary. */
  upToPct: number;
}

export interface Benefits {
  /** On a high-deductible health plan that allows an HSA. */
  hsaEligible: boolean;
  /** Yearly amount the employer deposits into an HSA for employees who open one. */
  employerHsaAnnual: number;
  /** The user has opened the HSA and receives the employer deposit. */
  hsaOpened: boolean;
  filingStatus: "single" | "married_joint" | "head_of_household";
  /** Adjusted gross income for the tax year, if known; 0 = estimate from salary. */
  agi: number;
  /** Full-time student or claimed as a dependent: not eligible for the Saver's Credit. */
  studentOrDependent: boolean;
  /** The user said their employer puts nothing into an HSA (stops asking). */
  hsaNoEmployerDeposit?: boolean;
  /** Whether the workplace plan matches student loan payments (SECURE 2.0 §110). */
  studentLoanMatch?: "yes" | "no" | "unknown";
  /** Enrolled in that program, so loan payments already earn the match. */
  studentLoanMatchEnrolled?: boolean;
  /** EITC qualifying children (3 = three or more); undefined = not asked yet. */
  qualifyingChildren?: 0 | 1 | 2 | 3;
  /** Whether last year's return included the EITC. "yes" means it's already claimed. */
  eitcLastYear?: "yes" | "no";
  /** Tuition and required fees paid this tax year, dollars; 0 = none; undefined = not asked. */
  educationPaid?: number;
  /** The student is in their first four years of college, at least half-time (AOTC). */
  educationFirstFour?: boolean;
  /** Month the employer's open enrollment usually starts (1–12), if the user told us. */
  openEnrollmentMonth?: number;
}

export interface Recurring {
  id: string;
  name: string;
  /** Monthly cost; weekly charges are converted (× 52 / 12). */
  monthly: number;
  status: "active" | "cancelled";
  /** ISO date the user cancelled it. */
  cancelledAt?: string;
  /** Found in a linked account's transactions; `key` is the normalized merchant. */
  source?: { linkId: string; key: string };
  cadence?: "monthly" | "weekly";
  /** Last charge seen. */
  lastSeen?: string;
  /** Monthly cost before a price rise, and when the higher price first appeared. */
  previousMonthly?: number;
  priceRoseAt?: string;
  /** The user looked at it and chose to keep it. */
  keptAt?: string;
  /** First charge seen after the user said they cancelled. */
  stillChargingSince?: string;
}

export type FeeKind = "maintenance" | "overdraft" | "atm" | "other";

/** What one link's transactions showed about fees. Derived on the device; the transactions are not kept. */
export interface FeeSummary {
  linkId: string;
  /** When the transactions were fetched. */
  asOf: string;
  windowDays: number;
  items: { kind: FeeKind; count: number; total: number; latestAmount: number; lastDate: string }[];
  /**
   * Average monthly spending in the window, money out excluding transfers between the user's own
   * accounts (so a card payment isn't counted on top of the card's purchases). Only ever offered
   * as a suggestion the user confirms.
   */
  spendMonthly?: number;
}

export type FoundStatus = "identified" | "captured" | "dismissed";

export interface FoundEntry {
  /** Opportunity key, e.g. "F1" or "F6:<recurring id>". */
  key: string;
  status: FoundStatus;
  /** Yearly value at the time of the last status change, dollars. */
  annual: number;
  identifiedAt: string;
  capturedAt?: string;
  dismissedAt?: string;
}

/** What the user told us about leaving one job and starting the next. */
export interface JobChange {
  startedAt: string;
  leaving: {
    employer?: string;
    lastDay?: string;
    /** Employer match not yet vested, dollars, and the date it vests. */
    unvestedMatch?: number;
    vestDate?: string;
    /** Health FSA money not yet spent. */
    fsaBalance?: number;
    oldPlanBalance?: number;
  };
  joining: {
    employer?: string;
    startDate?: string;
    salary?: number;
    /** Simple match: `matchRate` (1 = 100%) up to `matchUpToPct` of pay. */
    matchRate?: number;
    matchUpToPct?: number;
    /** Rate the new plan enrolls people at automatically, if it does. */
    autoEnrollPct?: number;
    hsaOffered?: boolean;
  };
  /** Checklist items the user ticked. */
  done: string[];
  /** When Owed's numbers were switched to the new job. */
  appliedAt?: string;
}

/** What a search turned up. Amounts are only what an official search showed the user. */
export interface SearchResult {
  /** ISO date of the last search. */
  searchedAt?: string;
  /** Dollars found; 0 = searched, nothing found. Undefined = not searched yet. */
  found?: number;
}

/** A state (or DC) the user lived or worked in: unclaimed property is held by the state. */
export interface ForgottenPlace extends SearchResult {
  /** USPS code, e.g. "CA". */
  code: string;
}

/** A past employer whose retirement plan the user may have left money in. */
export interface PastEmployer extends SearchResult {
  id: string;
  name: string;
  /** Year they left, if known. */
  leftYear?: number;
}

export interface Forgotten {
  places: ForgottenPlace[];
  employers: PastEmployer[];
}

export interface NetWorthPoint {
  /** Month, YYYY-MM. */
  month: string;
  netWorth: number;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  /** ISO date (YYYY-MM-DD). */
  targetDate: string;
}

export const uid = () => globalThis.crypto.randomUUID();

/** Fill fields added after a vault was first written, and drop retired ones. */
export function normalizeProfile(raw: Profile): Profile {
  const base = emptyProfile();
  const { expectedReturnPct: _e, inflationPct: _i, ...retirement } = (raw.retirement ?? {}) as Profile["retirement"] & {
    expectedReturnPct?: number;
    inflationPct?: number;
  };
  return {
    ...base,
    ...raw,
    about: { ...base.about, ...raw.about },
    income: { ...base.income, ...raw.income },
    benefits: { ...base.benefits, ...raw.benefits },
    recurring: Array.isArray(raw.recurring) ? raw.recurring : [],
    fees: Array.isArray(raw.fees) ? raw.fees : [],
    found: Array.isArray(raw.found) ? raw.found : [],
    history: Array.isArray(raw.history) ? raw.history : [],
    jobChange: raw.jobChange && typeof raw.jobChange === "object" ? { ...raw.jobChange, leaving: raw.jobChange.leaving ?? {}, joining: raw.jobChange.joining ?? {}, done: Array.isArray(raw.jobChange.done) ? raw.jobChange.done : [] } : undefined,
    forgotten: {
      places: Array.isArray(raw.forgotten?.places) ? raw.forgotten.places : [],
      employers: Array.isArray(raw.forgotten?.employers) ? raw.forgotten.employers : [],
    },
    retirement: { ...base.retirement, ...retirement, matchTiers: Array.isArray(retirement.matchTiers) ? retirement.matchTiers : [] },
    settings: { ...base.settings, ...raw.settings },
  };
}

export function emptyProfile(): Profile {
  return {
    schema: 1,
    about: { age: 30, retirementAge: 65, dependents: 0, incomeStability: "stable" },
    income: { monthlyNet: 0, grossAnnual: 0 },
    expenses: [],
    accounts: [],
    debts: [],
    goals: [],
    benefits: {
      hsaEligible: false,
      employerHsaAnnual: 0,
      hsaOpened: false,
      filingStatus: "single",
      agi: 0,
      studentOrDependent: false,
    },
    recurring: [],
    fees: [],
    found: [],
    history: [],
    forgotten: { places: [], employers: [] },
    retirement: {
      contributionPct: 0,
      employerMatchPct: 0,
      matchTiers: [],
      otherMonthly: 0,
      stockPct: 60,
      planToAge: 95,
      desiredAnnualSpend: 0,
      guaranteedIncome: 0,
    },
    settings: { autoLockMinutes: 10, currency: "USD" },
  };
}

/** A realistic example so a new user can see the advice engine working immediately. */
export function sampleProfile(): Profile {
  return {
    ...emptyProfile(),
    about: { age: 32, retirementAge: 65, dependents: 1, incomeStability: "stable" },
    income: { monthlyNet: 5400, grossAnnual: 88000 },
    expenses: [
      { id: uid(), name: "Rent", monthly: 1750, kind: "need" },
      { id: uid(), name: "Groceries", monthly: 520, kind: "need" },
      { id: uid(), name: "Utilities & phone", monthly: 210, kind: "need" },
      { id: uid(), name: "Insurance", monthly: 180, kind: "need" },
      { id: uid(), name: "Transport", monthly: 240, kind: "need" },
      { id: uid(), name: "Dining out", monthly: 380, kind: "want" },
      { id: uid(), name: "Subscriptions", monthly: 65, kind: "want" },
      { id: uid(), name: "Travel & fun", monthly: 300, kind: "want" },
    ],
    accounts: [
      { id: uid(), name: "Checking", type: "cash", balance: 2400 },
      { id: uid(), name: "High-yield savings", type: "cash", balance: 4100 },
      { id: uid(), name: "401(k)", type: "retirement", balance: 31000 },
    ],
    debts: [
      { id: uid(), name: "Credit card", balance: 4800, apr: 24.9, minPayment: 120 },
      { id: uid(), name: "Car loan", balance: 11200, apr: 6.4, minPayment: 285 },
      { id: uid(), name: "Student loan", balance: 18500, apr: 4.5, minPayment: 210 },
    ],
    goals: [{ id: uid(), name: "Home down payment", target: 40000, saved: 3000, targetDate: isoYearsFromNow(5) }],
    retirement: {
      contributionPct: 3,
      employerMatchPct: 5,
      matchTiers: [],
      otherMonthly: 0,
      stockPct: 70,
      planToAge: 95,
      desiredAnnualSpend: 60000,
      guaranteedIncome: 22000,
    },
  };
}

function isoYearsFromNow(years: number) {
  const d = new Date();
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().slice(0, 10);
}

/**
 * Example member for the Owed screens and tests: 25, first job, $62k, a 401(k) at 2% against a
 * 100%-up-to-5% match, an IRA and brokerage account, card debt and a student loan. Illustrative.
 */
export function firstJobProfile(): Profile {
  const sandbox = { provider: "sandbox", syncedAt: "2026-12-07T06:30:00Z" };
  return {
    ...emptyProfile(),
    about: { age: 25, retirementAge: 65, dependents: 0, incomeStability: "stable" },
    income: { monthlyNet: 3860, grossAnnual: 62000 },
    expenses: [
      { id: uid(), name: "Rent", monthly: 1450, kind: "need" },
      { id: uid(), name: "Groceries", monthly: 380, kind: "need" },
      { id: uid(), name: "Utilities and phone", monthly: 160, kind: "need" },
      { id: uid(), name: "Transport", monthly: 140, kind: "need" },
      { id: uid(), name: "Eating out", monthly: 320, kind: "want" },
      { id: uid(), name: "Fun and travel", monthly: 250, kind: "want" },
    ],
    accounts: [
      { id: uid(), name: "Checking", type: "cash", kind: "checking", balance: 2400, apy: 0.01, source: { ...sandbox, externalId: "chk" } },
      { id: uid(), name: "Savings", type: "cash", kind: "savings", balance: 6600, apy: 0.4, source: { ...sandbox, externalId: "sav" } },
      {
        id: uid(), name: "Workplace 401(k)", type: "retirement", kind: "401k", balance: 6200,
        holdings: { stockPct: 90, bondPct: 10, cashPct: 0, expenseRatioPct: 0.65, uninvestedCash: 0 },
        source: { ...sandbox, externalId: "401k" },
      },
      {
        id: uid(), name: "Roth IRA", type: "retirement", kind: "roth_ira", balance: 2850,
        holdings: { stockPct: 100, bondPct: 0, cashPct: 0, expenseRatioPct: 0.5, uninvestedCash: 0 },
        source: { ...sandbox, externalId: "roth" },
      },
      {
        id: uid(), name: "Brokerage", type: "investment", kind: "brokerage", balance: 1400,
        holdings: { stockPct: 56, bondPct: 0, cashPct: 44, expenseRatioPct: 0.45, uninvestedCash: 620 },
        source: { ...sandbox, externalId: "brk" },
      },
    ],
    debts: [
      { id: uid(), name: "Visa card", kind: "card", balance: 3200, apr: 26.99, minPayment: 96, source: { ...sandbox, externalId: "visa" } },
      { id: uid(), name: "Student loan", kind: "student", balance: 21400, apr: 5.5, minPayment: 232, source: { ...sandbox, externalId: "loan" } },
    ],
    benefits: {
      hsaEligible: true,
      employerHsaAnnual: 500,
      hsaOpened: false,
      filingStatus: "single",
      agi: 0,
      studentOrDependent: false,
    },
    recurring: [
      { id: uid(), name: "Music streaming", monthly: 11.99, status: "active" },
      { id: uid(), name: "Gym membership", monthly: 41, status: "cancelled", cancelledAt: "2026-07-14" },
    ],
    history: [
      { month: "2026-06", netWorth: -9170 },
      { month: "2026-07", netWorth: -8375 },
      { month: "2026-08", netWorth: -7575 },
      { month: "2026-09", netWorth: -6772 },
      { month: "2026-10", netWorth: -5962 },
      { month: "2026-11", netWorth: -5150 },
    ],
    retirement: {
      contributionPct: 2,
      employerMatchPct: 5,
      matchTiers: [],
      otherMonthly: 100,
      stockPct: 90,
      planToAge: 95,
      desiredAnnualSpend: 50000,
      guaranteedIncome: 18000,
    },
  };
}


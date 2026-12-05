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
  retirement: {
    /** Percent of gross salary the user contributes to a workplace plan. */
    contributionPct: number;
    /** Employer matches 100% of contributions up to this percent of salary. */
    employerMatchPct: number;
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
  };
}

export interface Expense {
  id: string;
  name: string;
  monthly: number;
  kind: "need" | "want";
}

export interface Account {
  id: string;
  name: string;
  type: "cash" | "investment" | "retirement";
  balance: number;
}

export interface Debt {
  id: string;
  name: string;
  balance: number;
  /** Annual percentage rate, percent. */
  apr: number;
  minPayment: number;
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
    retirement: { ...base.retirement, ...retirement },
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
    retirement: {
      contributionPct: 0,
      employerMatchPct: 0,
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

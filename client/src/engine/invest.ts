/**
 * Investing preview (investor demo only, behind the preview flag; see owed/preview.ts).
 *
 * Not shipped to real users until counsel answers the questions in docs/legal: filtering or
 * ordering funds by a person's age moves toward a personalised recommendation. Everything here
 * is information, not advice: Owed is paid by no fund, and nothing here counts as Money Found.
 *
 * The fund list is SAMPLE DATA for the demo. Tickers and fees must come from a licensed data feed,
 * with dates, before anyone outside the company sees them as real.
 */
import type { Account, Profile } from "./types";

export const FUND_DATA_NOTE = "Sample data for the demo, not checked. The real version pulls tickers and fees from a licensed data feed, with dates.";

export type FundCategory = "us" | "intl" | "bonds" | "dividend" | "growth";

export interface Fund {
  ticker: string;
  name: string;
  category: FundCategory;
  /** Expense ratio, percent per year. Sample value. */
  expenseRatioPct: number;
}

export const CATEGORIES: Record<FundCategory, { title: string; what: string }> = {
  us: { title: "Whole US stock market", what: "Thousands of US companies in one fund. The usual core holding." },
  intl: { title: "Stocks outside the US", what: "Companies in other countries, so you're not betting on one economy." },
  bonds: { title: "Bonds", what: "Loans to governments and companies. Smaller swings, lower expected growth." },
  dividend: { title: "Dividend stocks", what: "Companies that pay out part of their profits. Narrower than the whole market." },
  growth: { title: "Large growth companies", what: "Concentrated in big tech. More swing than the whole market." },
};

/** Widely held ETFs by category. SAMPLE DATA: same list for everyone. */
export const FUNDS: Fund[] = [
  { ticker: "VTI", name: "Vanguard Total Stock Market ETF", category: "us", expenseRatioPct: 0.03 },
  { ticker: "VOO", name: "Vanguard S&P 500 ETF", category: "us", expenseRatioPct: 0.03 },
  { ticker: "IVV", name: "iShares Core S&P 500 ETF", category: "us", expenseRatioPct: 0.03 },
  { ticker: "SPY", name: "SPDR S&P 500 ETF Trust", category: "us", expenseRatioPct: 0.0945 },
  { ticker: "VXUS", name: "Vanguard Total International Stock ETF", category: "intl", expenseRatioPct: 0.05 },
  { ticker: "IXUS", name: "iShares Core MSCI Total International Stock ETF", category: "intl", expenseRatioPct: 0.07 },
  { ticker: "BND", name: "Vanguard Total Bond Market ETF", category: "bonds", expenseRatioPct: 0.03 },
  { ticker: "AGG", name: "iShares Core U.S. Aggregate Bond ETF", category: "bonds", expenseRatioPct: 0.03 },
  { ticker: "SCHD", name: "Schwab U.S. Dividend Equity ETF", category: "dividend", expenseRatioPct: 0.06 },
  { ticker: "QQQ", name: "Invesco QQQ Trust", category: "growth", expenseRatioPct: 0.2 },
];

export type Stage = "early" | "building" | "mid" | "near";
export const STAGE_LABEL: Record<Stage, string> = {
  early: "under 30",
  building: "30 to 39",
  mid: "40 to 49",
  near: "50 and over",
};
export const stageOf = (age: number): Stage => (age < 30 ? "early" : age < 40 ? "building" : age < 50 ? "mid" : "near");

/**
 * The age-based part of the preview, and the part needing legal review: the ORDER categories are
 * shown in for a stage. The funds in each category never change with age.
 */
const ORDER: Record<Stage, FundCategory[]> = {
  early: ["us", "intl", "growth", "dividend", "bonds"],
  building: ["us", "intl", "bonds", "dividend", "growth"],
  mid: ["us", "bonds", "intl", "dividend", "growth"],
  near: ["bonds", "us", "intl", "dividend", "growth"],
};

export function fundsByCategory(age: number): { category: FundCategory; funds: Fund[] }[] {
  return ORDER[stageOf(age)].map((category) => ({ category, funds: FUNDS.filter((f) => f.category === category) }));
}

/**
 * Target-date funds are named for the year you expect to retire, in five-year steps. Which one
 * matches is arithmetic from the user's own answers, not a judgement about them.
 */
export function targetDateYear(p: Pick<Profile, "about">, today: Date): { year: number; retireYear: number } {
  const retireYear = today.getFullYear() + Math.max(0, p.about.retirementAge - p.about.age);
  return { year: Math.round(retireYear / 5) * 5, retireYear };
}

/** Broad index funds often charge under this, percent per year. Used only to describe a fee. */
export const LOW_FEE_PCT = 0.1;

export interface OwnFee {
  account: Pick<Account, "id" | "name">;
  balance: number;
  expenseRatioPct: number;
  /** What the account's funds cost per year at today's balance. */
  yearlyCost: number;
  /** The same balance at LOW_FEE_PCT, for comparison only. */
  yearlyCostAtLow: number;
}

/** Facts about the funds the user already holds: what they cost a year. */
export function ownFees(p: Profile): { accounts: OwnFee[]; total: number } {
  const accounts = p.accounts
    .filter((a) => a.type !== "cash" && a.holdings && a.balance > 0)
    .map((a) => {
      const er = a.holdings!.expenseRatioPct;
      return {
        account: { id: a.id, name: a.name },
        balance: a.balance,
        expenseRatioPct: er,
        yearlyCost: Math.round((a.balance * er) / 100),
        yearlyCostAtLow: Math.round((a.balance * Math.min(er, LOW_FEE_PCT)) / 100),
      };
    });
  return { accounts, total: accounts.reduce((s, a) => s + a.yearlyCost, 0) };
}

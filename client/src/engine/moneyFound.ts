import { cashFlow, HIGH_INTEREST_APR } from "./advisor";
import {
  BENCHMARK_MAX_AGE_DAYS,
  daysBetween,
  EDUCATION_CREDITS,
  EITC_2026,
  FORGOTTEN_SOURCES,
  SAVERS_CREDIT_2026,
  STANDARD_DEDUCTION_2026,
  TBILL_3M,
} from "./reference";
import { SOURCES, WHY, type Source } from "./explain";
import { jobChangeConfirmed, jobChangeOpportunities } from "./jobChange";
import { daysSinceLastFee } from "./spending";
import { estimatedAgi, f12, f13, ownDeferral, planPay, taxFloor, withholdingInfo } from "./taxMoves";
import { forgottenOpportunities, forgottenSearches, type ForgottenSearch } from "./forgotten";
import type { Account, Debt, FoundEntry, FoundStatus, MatchTier, Profile } from "./types";

/**
 * Money Found: money that is already the user's and that a specific action would bring in.
 * Pure and deterministic, so it runs on-device like the rest of the engine.
 *
 * Honesty rules (PRODUCT_SPEC §2, GUARDRAILS G-10), enforced here and in the tests:
 *  1. Identified ≠ captured. Totals report them separately.
 *  2. Counterfactual: count only what changes because of the action.
 *  3. Conservative: when an input is unknown, take the lower value or ask; never guess high.
 *  4. No double counting: the same dollars are never counted by two items.
 *  5. Yearly and one-time amounts are summed separately.
 *  6. A captured recurring item counts for 12 months unless re-confirmed.
 *
 * Investment facts (fees, uninvested cash) are reported as information only. They are never
 * added to Money Found and never come with a "buy" or "sell" step: that would be investment
 * advice (REGULATORY_MEMO, COUNSEL_QUESTIONS C2).
 */

export type OpportunityCode = "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7" | "F11" | "F12" | "F13" | "F14" | "F15";

/** Items valued once rather than every year. */
const ONE_TIME_CODES: OpportunityCode[] = ["F4", "F7", "F12", "F13", "F15"];

export interface Opportunity {
  /** Stable key, matched against the Money Found log. */
  key: string;
  /**
   * Set when the move shouldn't lead right now, with the reason shown on it. Held moves stay
   * on the list but are never offered as this week's move (GUARDRAILS G-18).
   */
  held?: string;
  code: OpportunityCode;
  title: string;
  /** Past-tense title for when it's captured (receipts, captured lists). */
  doneTitle?: string;
  /** Dollars. */
  amount: number;
  cadence: "yearly" | "one_time";
  effort: "5 minutes" | "15 minutes" | "1 hour" | "a weekend";
  confidence: "high" | "medium" | "low";
  /** Plain-language steps; general, never naming a product or security. */
  steps: string[];
  /** Every assumption behind the amount, shown on tap. */
  assumptions: string[];
  /** The idea behind the move, in plain words (explain.ts). */
  why?: string;
  /** The official rule behind it, if any. */
  source?: Source;
  /** Guardrail class from GUARDRAILS.md / PRODUCT_SPEC §2. */
  guardrail: string;
  status: FoundStatus;
  capturedAt?: string;
  /** For captured items: when the 12-month count ends unless re-confirmed. */
  countsUntil?: string;
}

/** An item that needs one more answer before it can be valued. */
export interface Question {
  code: OpportunityCode;
  prompt: string;
  /** What the answer applies to, e.g. the account id for F2. */
  ref?: string;
}

export interface InfoItem {
  key: "fees" | "uninvested_cash" | "loan_plans" | "withholding";
  title: string;
  amount: number;
  detail: string;
}

export interface MoneyFound {
  /** Open items, highest value first. */
  open: Opportunity[];
  captured: Opportunity[];
  dismissed: Opportunity[];
  totals: {
    /** Everything identified this year that is open or captured (yearly items). */
    foundYearly: number;
    capturedYearly: number;
    waitingYearly: number;
    foundOneTime: number;
    capturedOneTime: number;
  };
  questions: Question[];
  /** Something entered doesn't add up (see inputChecks); new moves wait until it's checked. */
  needsCheck: boolean;
  /** Forgotten-money searches to do: no dollar figure until a search shows one. */
  searches: ForgottenSearch[];
  info: InfoItem[];
  /** Reference data that is stale or unverified. Shown in settings, never hidden. */
  warnings: string[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round = (n: number) => Math.round(n);
const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

// ---------- F1: employer match ----------

/** The tiers a plan uses; a plain `employerMatchPct` is one 100% tier. */
export function matchTiers(p: Profile): MatchTier[] {
  const r = p.retirement;
  if (r.matchTiers.length) return r.matchTiers;
  return r.employerMatchPct > 0 ? [{ rate: 1, upToPct: r.employerMatchPct }] : [];
}

/** Employer match, percent of salary, for a contribution of `contribPct` percent of salary. */
export function employerMatchPct(tiers: MatchTier[], contribPct: number): number {
  let prev = 0;
  let total = 0;
  for (const t of tiers) {
    const inTier = Math.max(0, Math.min(contribPct, t.upToPct) - prev);
    total += inTier * t.rate;
    prev = Math.max(prev, t.upToPct);
  }
  return total;
}

/** The smallest contribution that earns the whole match. */
export function fullMatchContributionPct(tiers: MatchTier[]): number {
  return tiers.reduce((m, t) => Math.max(m, t.upToPct), 0);
}

/** Yearly student loan payments, at the minimums: what a student-loan match program can count. */
export function studentLoanPaymentsYearly(p: Profile): number {
  return sum(p.debts.filter((d) => d.kind === "student" && d.balance > 0).map((d) => minPayment(d) * 12));
}

/**
 * The contribution, percent of pay, that the match currently sees. With a student-loan match the
 * plan treats loan payments as contributions, so they count toward the match too.
 */
function loanPctOfPay(p: Profile): number {
  const pay = planPay(p);
  return pay > 0 ? (studentLoanPaymentsYearly(p) / pay) * 100 : 0;
}

/**
 * F1 and F11 share one pool: the match the user isn't getting. F11 is the part their loan
 * payments can earn through a student-loan match (no take-home cost); F1 is the rest, earned by
 * contributing more. Together they never exceed the missed match.
 */
function matchSplit(p: Profile) {
  const tiers = matchTiers(p);
  const c = p.retirement.contributionPct;
  const full = fullMatchContributionPct(tiers);
  const slm = p.benefits.studentLoanMatch === "yes";
  const loanPct = slm ? loanPctOfPay(p) : 0;
  const viaLoans = Math.min(full, c + loanPct);
  const enrolled = slm && !!p.benefits.studentLoanMatchEnrolled;
  const salary = planPay(p);
  const m = (x: number) => (employerMatchPct(tiers, x) / 100) * salary;
  return {
    tiers, c, full, loanPct, enrolled, salary,
    /** Match the loan route adds (zero once enrolled: it's already earned). */
    f11: slm && !enrolled ? m(viaLoans) - m(c) : 0,
    /** Match still missing after the loan route. */
    f1: m(full) - m(slm ? viaLoans : c),
    /** Contribution that, with loan payments counted, earns the full match. */
    // Small tolerance so rounding noise in loan payments doesn't add a whole percent.
    neededPct: slm ? Math.max(c, Math.ceil(full - loanPct - 0.05)) : full,
  };
}

function f1(p: Profile): Opportunity | null {
  const { tiers, c, full, salary, f1: amount, neededPct, loanPct } = matchSplit(p);
  if (!tiers.length || salary <= 0 || amount < 1) return null;
  const slm = p.benefits.studentLoanMatch === "yes";
  // Raising a contribution lowers take-home pay; for someone already short each month, that
  // comes after getting the month to balance, not before.
  const cf = cashFlow(p);
  const costMonthly = ((neededPct - c) / 100) * salary / 12;
  const short = cf.income > 0 && cf.surplus < 0;
  const held = short
    ? `You're spending about ${dollars(-cf.surplus)} a month more than you take home, and this would lower take-home pay by up to ${dollars(costMonthly)} a month. Worth doing once the month balances.`
    : undefined;
  return {
    ...(held ? { held } : {}),
    key: "F1",
    code: "F1",
    title: "Claim the rest of your employer match",
    amount: round(amount),
    cadence: "yearly",
    effort: "5 minutes",
    confidence: p.retirement.matchTiers.length || p.retirement.employerMatchPct ? "high" : "medium",
    steps: [
      ...(held ? ["First get the month to balance: see When to get a pro for free help."] : []),
      "Open your benefits site and find your 401(k) contribution setting.",
      `Change it from ${c}% to ${neededPct}% of pay.`,
      "Check your plan's vesting schedule: match that hasn't vested can stay behind if you leave.",
    ],
    assumptions: [
      p.retirement.planPayAnnual === undefined
        ? `Salary ${dollars(salary)} before tax, all from the job with the 401(k) (we'll ask to check).`
        : `Pay at the job with the 401(k): ${dollars(salary)} a year before tax.`,
      `Match formula: ${tiers.map((t) => `${Math.round(t.rate * 100)}% up to ${t.upToPct}% of pay`).join(", then ")}.`,
      ...(slm ? [`Your student loan payments (about ${loanPct.toFixed(1)}% of pay) count toward the match too, so you need ${neededPct}%, not ${full}%.`] : []),
      "Counts only the employer's extra dollars, not your own contribution or investment growth.",
    ],
    guardrail: "M1 (counsel): contribution-rate suggestion",
    status: "identified",
  };
}

// ---------- F11: student-loan match ----------

function f11(p: Profile, questions: Question[]): Opportunity | null {
  const tiers = matchTiers(p);
  const loans = studentLoanPaymentsYearly(p);
  if (!tiers.length || planPay(p) <= 0 || loans <= 0) return null;
  if (p.retirement.contributionPct >= fullMatchContributionPct(tiers)) return null;
  const answer = p.benefits.studentLoanMatch ?? "unknown";
  if (answer === "unknown") {
    questions.push({ code: "F11", prompt: "Does your 401(k) match student loan payments? Many plans can now." });
    return null;
  }
  const { f11: amount, loanPct } = matchSplit(p);
  if (answer !== "yes" || amount < 1) return null;
  return {
    key: "F11",
    code: "F11",
    title: "Get your employer match from your student loan payments",
    doneTitle: "Enrolled in your student-loan match",
    amount: round(amount),
    cadence: "yearly",
    effort: "15 minutes",
    confidence: "medium",
    steps: [
      "On your benefits site, find the student loan match (sometimes called a qualified student loan payment program).",
      "Enroll, and certify your loan payments when the plan asks, usually once a year.",
      "Keep paying your loans as usual. The match goes into your 401(k) without changing your take-home pay.",
    ],
    assumptions: [
      `Your student loan minimums, ${dollars(loans)} a year (about ${loanPct.toFixed(1)}% of pay), counted as if they were contributions.`,
      "Plans set their own rules: which loans qualify, how often you certify, and when the match is deposited. Check yours.",
      "Counts only match you aren't getting now. If you also raise your contribution, the rest shows under the employer match move.",
    ],
    guardrail: "M1 (counsel): plan feature, no loan or investment advice",
    status: "identified",
  };
}

/** Federal repayment options are information only: the rules change often and are not valued here. */
function loanPlanInfo(p: Profile): InfoItem[] {
  const student = p.debts.filter((d) => d.kind === "student" && d.balance > 0);
  if (!student.length) return [];
  return [
    {
      key: "loan_plans",
      title: "Student loan repayment options",
      amount: 0,
      detail:
        "If any of your loans are federal, the official Loan Simulator on studentaid.gov compares the repayment plans you qualify for, including income-driven ones, and Public Service Loan Forgiveness if you work for government or a nonprofit. The rules changed in 2025 and 2026, so we don't estimate these.",
    },
  ];
}

// ---------- F2: idle cash ----------

/** One month of essentials, or a conservative stand-in when spending isn't known. */
/**
 * Months of spending kept in checking before any cash counts as idle: one with steady pay, two
 * when pay swings, three with no pay coming in (that cash is what they live on).
 */
export function bufferMonths(p: Profile): 1 | 2 | 3 {
  if (p.income.monthlyNet <= 0) return 3;
  return p.about.incomeStability === "variable" ? 2 : 1;
}

function oneMonth(p: Profile): number {
  const cf = cashFlow(p);
  const essentials = cf.needs + cf.debtMinimums;
  if (essentials > 0) return essentials;
  if (p.income.monthlyNet > 0) return p.income.monthlyNet;
  return p.income.grossAnnual > 0 ? (p.income.grossAnnual / 12) * 0.75 : 0;
}

function cashBuffer(p: Profile): number {
  return oneMonth(p) * bufferMonths(p);
}

/** Rate an account earns; unknown checking = 0, unknown anything else = not assessable. */
function knownApy(a: Account): number | undefined {
  if (a.apy !== undefined) return a.apy;
  if (a.kind === "checking") return 0;
  return undefined;
}

/** Below this, moving money isn't worth the 15 minutes; the practice run showed $3 moves. */
export const F2_MIN_YEARLY = 25;

function f2(p: Profile, questions: Question[]): Opportunity | null {
  const cash = p.accounts.filter((a) => a.type === "cash" && a.balance > 0);
  if (!cash.length) return null;
  // No pay and no idea what a month costs: there's no safe way to size a buffer.
  if (p.income.monthlyNet <= 0 && oneMonth(p) <= 0) return null;
  const benchmark = TBILL_3M.value;
  // Keep the buffer in the account that already pays the least.
  let buffer = cashBuffer(p);
  let gain = 0;
  let assessed = 0;
  const sorted = [...cash].sort((a, b) => (knownApy(a) ?? 99) - (knownApy(b) ?? 99));
  for (const a of sorted) {
    const apy = knownApy(a);
    const keep = Math.min(buffer, a.balance);
    buffer -= keep;
    const excess = a.balance - keep;
    if (excess <= 0) continue;
    if (apy === undefined) {
      if (!questions.some((q) => q.code === "F2"))
        questions.push({ code: "F2", prompt: `What interest rate does ${a.name || "your savings"} pay?`, ref: a.id });
      continue;
    }
    // Only count a gap worth acting on; within half a point is noise.
    if (benchmark - apy < 0.5) continue;
    gain += (excess * (benchmark - apy)) / 100;
    assessed += excess;
  }
  if (gain < F2_MIN_YEARLY) return null;
  return {
    key: "F2",
    code: "F2",
    title: "Put idle cash somewhere it earns",
    amount: round(gain),
    cadence: "yearly",
    effort: "15 minutes",
    confidence: "medium",
    steps: [
      bufferMonths(p) === 1 ? "Keep a month of spending in checking." : `Keep ${bufferMonths(p)} months of spending in checking.`,
      `Move the rest (${dollars(assessed)}) to an FDIC- or NCUA-insured savings account paying close to the Treasury bill rate.`,
      "Compare a few; we don't recommend a specific bank.",
    ],
    assumptions: [
      `Benchmark: 3-month Treasury bill yield, ${benchmark}% (${TBILL_3M.asOf}). Savings rates change.`,
      bufferMonths(p) === 1
        ? `A one-month buffer of ${dollars(cashBuffer(p))} stays in checking.`
        : `A ${bufferMonths(p)}-month buffer of ${dollars(cashBuffer(p))} stays in checking, because ${bufferMonths(p) === 3 ? "no pay is coming in right now" : "your pay varies"}.`,
      "Rates you didn't enter for checking are taken as 0%.",
    ],
    guardrail: "Safe: general information, no product named",
    status: "identified",
  };
}

// ---------- F3: high-interest debt ----------

/** Interest over the next `months` on the given debts, paying minimums plus `extra` (avalanche). */
export function interestOver(debts: Debt[], extra: number, months: number): number {
  const live = debts.filter((d) => d.balance > 0).map((d) => ({ ...d, rem: d.balance }));
  const order = [...live].sort((a, b) => b.apr - a.apr);
  let interest = 0;
  for (let m = 0; m < months; m++) {
    for (const d of live) {
      const i = (d.rem * d.apr) / 1200;
      d.rem += i;
      interest += i;
    }
    let avail = Math.max(0, extra);
    for (const d of live) {
      const pay = Math.min(d.rem, minPayment(d));
      d.rem -= pay;
    }
    for (const d of order) {
      const t = live.find((x) => x.id === d.id)!;
      const pay = Math.min(avail, t.rem);
      t.rem -= pay;
      avail -= pay;
    }
  }
  return interest;
}

/** Entered minimum, or the common card formula: 1% of balance plus a month's interest. */
export function minPayment(d: Debt): number {
  if (d.minPayment > 0) return d.minPayment;
  return d.balance * 0.01 + (d.balance * d.apr) / 1200;
}

function f3(p: Profile, questions: Question[]): Opportunity | null {
  const high = p.debts.filter((d) => d.balance > 0 && d.apr >= HIGH_INTEREST_APR);
  if (!high.length) return null;
  const cf = cashFlow(p);
  const spendingKnown = p.expenses.length > 0 && cf.income > 0;
  if (!spendingKnown) {
    questions.push({ code: "F3", prompt: "Roughly what do you spend each month? We'll size a payoff plan you can keep." });
    return null;
  }
  const extra = Math.max(0, cf.surplus);
  if (extra < 1) return null;
  const saved = interestOver(high, 0, 12) - interestOver(high, extra, 12);
  if (saved < 1) return null;
  const top = [...high].sort((a, b) => b.apr - a.apr)[0];
  return {
    key: "F3",
    code: "F3",
    title: `Stop paying ${top.apr}% on ${top.name || "your card"}`,
    amount: round(saved),
    cadence: "yearly",
    effort: "15 minutes",
    confidence: "high",
    steps: [
      `Set up an automatic payment of ${dollars(minPayment(top) + extra)} a month to ${top.name || "the highest-rate debt"}.`,
      "Keep paying the minimum on everything else; when one is paid off, roll its payment into the next highest rate.",
      "A balance transfer can cut interest further, but check the transfer fee and when the promotional rate ends.",
    ],
    assumptions: [
      `${dollars(extra)} a month left after spending and minimum payments goes to debt above ${HIGH_INTEREST_APR}% APR.`,
      "Counts only interest avoided in the next 12 months, compared with paying the minimum.",
      "Minimums you didn't enter use 1% of the balance plus a month's interest.",
    ],
    guardrail: "Safe; credit-repair line (G-5)",
    status: "identified",
  };
}

// ---------- F4: Saver's Credit ----------

/** `taxLeft`: the conservative income tax estimate not already used by another counted credit. */
function f4(p: Profile, taxLeft: number): Opportunity | null {
  const b = p.benefits;
  if (b.studentOrDependent || p.about.age < 18) return null;
  const own = ownDeferral(p) + p.retirement.otherMonthly * 12;
  if (own <= 0) return null;
  const agi = estimatedAgi(p);
  const band = SAVERS_CREDIT_2026.value.bands[b.filingStatus].find((x) => agi <= x.agiUpTo);
  if (!band) return null;
  // Only the user's own contributions are known, so a spouse's are never counted.
  const credit = band.rate * Math.min(own, SAVERS_CREDIT_2026.value.maxContributionPerPerson);
  const amount = Math.min(credit, Math.max(0, taxLeft));
  if (amount < 1) return null;
  return {
    key: "F4",
    code: "F4",
    title: "Claim the Saver's Credit on your tax return",
    amount: round(amount),
    cadence: "one_time",
    effort: "15 minutes",
    confidence: "medium",
    steps: [
      `When you file your ${SAVERS_CREDIT_2026.value.taxYear} return, include IRS Form 8880.`,
      "Most tax software asks about retirement contributions; answer yes.",
    ],
    assumptions: [
      `Income about ${dollars(agi)} (${b.agi > 0 ? "as you entered" : "salary minus 401(k) contributions"}), filing ${b.filingStatus.replace("_", " ")}.`,
      `Credit rate ${band.rate * 100}% on up to ${dollars(SAVERS_CREDIT_2026.value.maxContributionPerPerson)} of your contributions (${SAVERS_CREDIT_2026.source}).`,
      "The credit can't exceed your income tax; we cap it at a low estimate of that tax, less any other credit we count against it.",
      "General tax information, not tax advice.",
    ],
    guardrail: "Tax info: general and statutory only (G-9)",
    status: "identified",
  };
}

// ---------- F5: HSA ----------

function f5(p: Profile, questions: Question[]): Opportunity | null {
  const b = p.benefits;
  if (!b.hsaEligible || b.hsaOpened) return null;
  if (b.employerHsaAnnual <= 0) {
    if (b.hsaNoEmployerDeposit) return null;
    questions.push({ code: "F5", prompt: "Does your employer put money into an HSA if you open one? How much a year?" });
    return null;
  }
  return {
    key: "F5",
    code: "F5",
    title: "Open your HSA to get your employer's deposit",
    amount: round(b.employerHsaAnnual),
    cadence: "yearly",
    effort: "15 minutes",
    confidence: "high",
    steps: ["Open the HSA through your benefits site.", "Confirm the employer deposit appears on your next statement."],
    assumptions: [
      `Your employer deposits ${dollars(b.employerHsaAnnual)} a year into an HSA, as you entered.`,
      "Tax savings on your own contributions are not counted.",
      "General tax information, not tax advice.",
    ],
    guardrail: "Tax info (G-9)",
    status: "identified",
  };
}

// ---------- F6: subscriptions (counted only once captured) ----------

const fmtDate = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * A charge the user cancelled that kept charging. It stops counting as captured and becomes an
 * open item, because the money isn't in their pocket after all.
 */
function f6StillCharging(p: Profile): Opportunity[] {
  return p.recurring
    .filter((r) => r.status === "cancelled" && r.stillChargingSince)
    .map((r) => ({
      key: `F6:${r.id}`,
      code: "F6" as const,
      title: `${r.name} is still charging you`,
      doneTitle: `Stopped ${r.name} for good`,
      amount: round(r.monthly * 12),
      cadence: "yearly" as const,
      effort: "15 minutes" as const,
      confidence: "high" as const,
      steps: [
        `Contact ${r.name} with your cancellation date (${fmtDate(r.cancelledAt!)}) and any confirmation, and ask for the later charges back.`,
        "If they won't stop or refund, dispute the charges with your card issuer or bank. For a credit card, billing disputes are generally due within 60 days of the statement that shows the charge.",
        "Mark this done when the charges stop. We'll check the next transactions to confirm.",
      ],
      assumptions: [
        `You marked it cancelled on ${fmtDate(r.cancelledAt!)}; a charge appeared on ${fmtDate(r.stillChargingSince!)}.`,
        `${dollars(r.monthly)} a month, counted for a year.`,
      ],
      guardrail: "Safe",
      status: "identified" as const,
    }));
}

function f6(p: Profile): Opportunity[] {
  return p.recurring
    .filter((r) => r.status === "cancelled" && r.cancelledAt && !r.stillChargingSince)
    .map((r) => ({
      key: `F6:${r.id}`,
      code: "F6" as const,
      title: `Cancelled ${r.name}`,
      amount: round(r.monthly * 12),
      cadence: "yearly" as const,
      effort: "5 minutes" as const,
      confidence: "high" as const,
      steps: [],
      assumptions: [`${dollars(r.monthly)} a month you no longer pay.`],
      guardrail: "Safe",
      status: "captured" as const,
      capturedAt: r.cancelledAt,
    }));
}

// ---------- F14: bank fees ----------

/** A fee counts as current if one was charged within this many days of the last fetch. */
const FEE_RECENT_DAYS = 60;

function f14(p: Profile): Opportunity | null {
  const live = p.fees.filter((f) => (daysSinceLastFee(f) ?? Infinity) <= FEE_RECENT_DAYS);
  if (!live.length) return null;
  const items = live.flatMap((f) => f.items);
  // A monthly fee seen at least twice is counted for a year; one-off fees only as charged.
  const value = (i: (typeof items)[number]) => (i.kind === "maintenance" && i.count >= 2 ? i.latestAmount * 12 : i.total);
  const amount = sum(items.map(value));
  if (amount < 1) return null;
  const has = (k: string) => items.some((i) => i.kind === k);
  const window = Math.max(...live.map((f) => f.windowDays));
  const label: Record<string, string> = { maintenance: "monthly account fees", overdraft: "overdraft fees", atm: "ATM fees", other: "other fees" };
  return {
    key: "F14",
    code: "F14",
    title: "Stop paying bank fees",
    doneTitle: "Stopped paying bank fees",
    amount: round(amount),
    cadence: "yearly",
    effort: "15 minutes",
    confidence: "medium",
    steps: [
      "Ask your bank to refund the most recent fees. Many will, especially the first time. It can't hurt to ask.",
      ...(has("maintenance")
        ? ["Ask what waives the monthly fee (often a minimum balance or a direct deposit), or move to an account with no monthly fee. We don't recommend a specific bank."]
        : []),
      ...(has("overdraft")
        ? [
            "Turn off overdraft coverage for debit card and ATM transactions. Banks need your opt-in to charge those fees, so you can opt out: a declined purchase costs nothing.",
            "Set a low-balance alert in your bank's app.",
          ]
        : []),
      ...(has("atm") ? ["Use your bank's own ATM network, or get cash back at a store checkout."] : []),
    ],
    assumptions: [
      `Seen in the last ${window} days on linked accounts: ${items.map((i) => `${label[i.kind]} ${dollars(i.total)} (${i.count}×)`).join(", ")}.`,
      "Monthly fees seen at least twice are counted for a year. One-off fees are counted only as charged, not projected.",
      "Captured when your next transactions show no fees for two months.",
    ],
    guardrail: "Safe: general information, no product named",
    status: "identified",
  };
}

// ---------- investment information (never counted) ----------

function investmentInfo(p: Profile): InfoItem[] {
  const inv = p.accounts.filter((a) => a.type !== "cash" && a.holdings && a.balance > 0);
  const out: InfoItem[] = [];
  const fees = sum(inv.map((a) => (a.balance * a.holdings!.expenseRatioPct) / 100));
  if (fees >= 1) {
    const avg = (fees / sum(inv.map((a) => a.balance))) * 100;
    out.push({
      key: "fees",
      title: "Fund fees you pay",
      amount: round(fees),
      detail: `About ${dollars(fees)} a year (a ${avg.toFixed(2)}% average expense ratio). Fees come out of returns whether markets rise or fall.`,
    });
  }
  const idle = sum(inv.map((a) => a.holdings!.uninvestedCash));
  if (idle >= 1) {
    out.push({
      key: "uninvested_cash",
      title: "Cash in investment accounts that isn't invested",
      amount: round(idle),
      detail: "Deposits sometimes sit as cash until you choose what to buy. What to do with it is your call.",
    });
  }
  return out;
}

// ---------- assembling ----------

const COUNT_DAYS = 365;

function addDays(iso: string, days: number) {
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Detect and value every opportunity, then apply the user's log: dismissed items stay
 * dismissed, captured items count for 12 months, and an item that disappears because the user
 * acted (for example, a linked 401(k) now shows the higher contribution) becomes captured at
 * the value it had when it was identified.
 */
/**
 * Numbers that can't both be right. Until the user checks them, no new moves are shown: one
 * absurd figure (a $37,000 monthly payment) would undo trust in all the others.
 */
export function inputChecks(p: Profile): Question[] {
  const qs: Question[] = [];
  const { monthlyNet: net, grossAnnual: gross } = p.income;
  if (gross > 0 && net * 12 > gross)
    qs.push({ code: "F3", ref: "income", prompt: `Your take-home is ${dollars(net)} a month, more than your ${dollars(gross)} yearly pay before tax. Is ${dollars(net)} what you take home in a year?` });
  const c = p.retirement.contributionPct;
  if (c > 25 && p.retirement.contributionCheckedPct !== c)
    qs.push({ code: "F1", ref: "rate", prompt: `You put ${c}% of your pay into your 401(k). Is that right?` });
  return qs;
}

export function moneyFound(p: Profile, today: string): MoneyFound {
  const checks = inputChecks(p);
  const questions: Question[] = [];
  // Non-refundable credits share one tax estimate: education first, then the Saver's Credit
  // (the order of Schedule 3). A dismissed education credit leaves the tax for the next one.
  const education = f13(p, questions, taxFloor(p));
  const educationDismissed = p.found.some((e) => e.key === "F13" && e.status === "dismissed");
  const taxLeft = taxFloor(p) - (educationDismissed ? 0 : education.taxUsed);
  const detected = checks.length ? [] : [
    ...[f1(p), f11(p, questions), f2(p, questions), f3(p, questions), f4(p, taxLeft), f5(p, questions), f12(p, questions), education.o, f14(p)].filter(
      (o): o is Opportunity => !!o,
    ),
    ...forgottenOpportunities(p),
    ...f6StillCharging(p),
    ...jobChangeOpportunities(p, today),
  ];
  const log = new Map(p.found.map((e) => [e.key, e]));
  const open: Opportunity[] = [];
  const captured: Opportunity[] = [...f6(p)];
  const dismissed: Opportunity[] = [];

  for (const o of detected) {
    const e = log.get(o.key);
    if (e?.status === "dismissed") dismissed.push({ ...o, status: "dismissed" });
    else if (e?.status === "captured") captured.push({ ...o, title: o.doneTitle ?? o.title, amount: e.annual, status: "captured", capturedAt: e.capturedAt });
    else open.push(o);
  }
  // Logged items no longer detected: captured ones keep counting. Identified ones count as
  // captured only when the data shows the user acted (rule 3: a balance or surplus that merely
  // changed is not a capture), otherwise they quietly drop off.
  for (const e of p.found) {
    if (detected.some((o) => o.key === e.key) || e.key.startsWith("F6:")) continue;
    if (e.status === "dismissed") continue;
    if (e.status === "identified" && !confirmedByData(e.key, p)) continue;
    captured.push({
      key: e.key,
      code: (e.key.split(":")[0] as OpportunityCode),
      title: TITLES[(e.key.split(":")[0] as OpportunityCode)] ?? e.key,
      amount: e.annual,
      cadence: ONE_TIME_CODES.includes(e.key.split(":")[0] as OpportunityCode) ? "one_time" : "yearly",
      effort: "5 minutes",
      confidence: "high",
      steps: [],
      assumptions: ["Value as it was when we found it."],
      guardrail: "",
      status: "captured",
      capturedAt: e.capturedAt ?? today,
    });
  }
  for (const c of captured) if (c.capturedAt && c.cadence === "yearly") c.countsUntil = addDays(c.capturedAt, COUNT_DAYS);
  const counting = captured.filter((c) => !c.countsUntil || c.countsUntil > today);

  open.sort((a, b) => Number(!!a.held) - Number(!!b.held) || b.amount - a.amount);
  // Two jobs, or side work, would overstate the match: ask once, when the match is in play.
  if (open.some((o) => o.code === "F1" || o.code === "F11") && p.retirement.planPayAnnual === undefined && p.income.grossAnnual > 0)
    questions.push({ code: "F1", ref: "plan_pay", prompt: `How much of your ${dollars(p.income.grossAnnual)} a year is pay from the job with the 401(k)?` });
  // Questions about the bigger, yearly items first; the tax-return questions last.
  const ask = (q: Question) => ["F12", "F13"].indexOf(q.code) + 1;
  questions.sort((a, b) => ask(a) - ask(b));
  const yearly = (xs: Opportunity[]) => sum(xs.filter((x) => x.cadence === "yearly").map((x) => x.amount));
  const oneTime = (xs: Opportunity[]) => sum(xs.filter((x) => x.cadence === "one_time").map((x) => x.amount));

  const warnings: string[] = [];
  const age = daysBetween(TBILL_3M.asOf, today);
  if (age > BENCHMARK_MAX_AGE_DAYS) warnings.push(`The Treasury bill benchmark is ${age} days old.`);
  const forgottenInUse = p.forgotten.places.length + p.forgotten.employers.length > 0;
  for (const d of [TBILL_3M, SAVERS_CREDIT_2026, STANDARD_DEDUCTION_2026, EITC_2026, EDUCATION_CREDITS, ...(forgottenInUse ? [FORGOTTEN_SOURCES] : [])])
    if (d.retrieved === "secondary") warnings.push(`Unverified against the primary source: ${d.source}.`);
  if (Number(today.slice(0, 4)) > SAVERS_CREDIT_2026.value.taxYear + 1)
    warnings.push("Saver's Credit figures are for an old tax year.");
  if (Number(today.slice(0, 4)) > EITC_2026.value.taxYear + 1) warnings.push("Earned Income Tax Credit figures are for an old tax year.");

  const explained = (xs: Opportunity[]) => xs.map((o) => ({ ...o, why: o.why ?? WHY[o.code], source: o.source ?? SOURCES[o.code] }));
  return {
    open: explained(open),
    captured: explained(counting),
    dismissed: explained(dismissed),
    totals: {
      foundYearly: yearly(open) + yearly(counting),
      capturedYearly: yearly(counting),
      waitingYearly: yearly(open),
      foundOneTime: oneTime(open) + oneTime(counting),
      capturedOneTime: oneTime(counting),
    },
    // While a number needs checking, that's the only question: the others can wait.
    questions: checks.length ? checks : questions,
    needsCheck: checks.length > 0,
    searches: forgottenSearches(p, today),
    info: [...investmentInfo(p), ...loanPlanInfo(p), ...withholdingInfo(p)],
    warnings,
  };
}

/** True when the profile itself shows the action was taken. */
export function confirmedByData(key: string, p: Profile): boolean {
  if (key === "F1") {
    const tiers = matchTiers(p);
    const loans = p.benefits.studentLoanMatch === "yes" && p.benefits.studentLoanMatchEnrolled ? loanPctOfPay(p) : 0;
    return tiers.length > 0 && p.retirement.contributionPct + loans >= fullMatchContributionPct(tiers);
  }
  if (key === "F5") return p.benefits.hsaOpened;
  if (key.startsWith("F15:")) return jobChangeConfirmed(key, p);
  // Fees were seen, and none in the last two months of linked transactions.
  if (key === "F14") return p.fees.length > 0 && p.fees.every((f) => (daysSinceLastFee(f) ?? Infinity) > FEE_RECENT_DAYS);
  if (key === "F11") return p.benefits.studentLoanMatch === "yes" && !!p.benefits.studentLoanMatchEnrolled;
  return false;
}

const TITLES: Record<OpportunityCode, string> = {
  F1: "Claimed your full employer match",
  F2: "Moved idle cash to earn interest",
  F3: "Cut high-interest debt",
  F4: "Claimed the Saver's Credit",
  F5: "Opened your HSA",
  F6: "Cancelled a subscription",
  F7: "Found forgotten money",
  F11: "Enrolled in your student-loan match",
  F12: "Claimed the Earned Income Tax Credit",
  F13: "Claimed an education credit",
  F14: "Stopped paying bank fees",
  F15: "Kept money from your old job",
};

/** Log changes: mark an item captured or dismissed, or record it as identified. */
export function logFound(
  found: FoundEntry[],
  o: Pick<Opportunity, "key" | "amount">,
  status: FoundStatus,
  today: string,
): FoundEntry[] {
  const prev = found.find((e) => e.key === o.key);
  const next: FoundEntry = {
    key: o.key,
    status,
    annual: o.amount,
    identifiedAt: prev?.identifiedAt ?? today,
    capturedAt: status === "captured" ? today : prev?.capturedAt,
    dismissedAt: status === "dismissed" ? today : undefined,
  };
  return [...found.filter((e) => e.key !== o.key), next];
}

/** Record every open opportunity in the log, so a later change can be recognised as captured. */
export function rememberOpen(found: FoundEntry[], mf: MoneyFound, today: string): FoundEntry[] {
  let out = found;
  for (const o of mf.open) {
    const e = out.find((x) => x.key === o.key);
    if (!e) out = logFound(out, o, "identified", today);
    else if (e.status === "identified" && e.annual !== o.amount) out = out.map((x) => (x.key === o.key ? { ...x, annual: o.amount } : x));
  }
  return out;
}

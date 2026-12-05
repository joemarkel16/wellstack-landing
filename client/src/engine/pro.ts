import { cashFlow } from "./advisor";
import type { Profile } from "./types";

/**
 * "When to get a pro": the honest edge of what Owed does. Each signal names a situation in the
 * user's own numbers where a person is worth more than an app, the kind of professional (never a
 * firm: GUARDRAILS G-1, G-6, G-7), what it usually costs, and where help is free. It also says
 * where paying is a mistake, such as paid student-loan "relief". Pure; nothing is counted as
 * Money Found.
 *
 * Thresholds are deliberately round and stated in the text, so a user can see why a signal shows.
 */

export type ProKind = "credit_counselor" | "tax_pro" | "planner" | "estate_attorney" | "loan_servicer";

export interface ProSignal {
  id: string;
  kind: ProKind;
  /** "now": the situation can get worse quickly. "consider": worth a one-time conversation. */
  level: "now" | "consider";
  title: string;
  /** Why, from the user's own numbers. */
  why: string;
  who: string;
  cost: string;
  /** Questions to ask, or how to find one. */
  how: string[];
}

/** Unsecured debt this large relative to pay is hard to clear with payoff math alone. */
export const UNSECURED_DEBT_SHARE = 0.5;
/** A one-time decision about this much money can be worth an hour of a planner's time. */
export const BIG_DECISION = 50_000;
export const BIG_STUDENT_DEBT = 50_000;

const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

/** How to check anyone who calls themselves an advisor or planner. */
export const VETTING = [
  'Ask: "Are you a fiduciary for everything you recommend to me, and will you put that in writing?"',
  'Ask: "How are you paid?" Fee-only means you pay them directly and they earn nothing from products they suggest.',
  "Look them up before you meet: FINRA BrokerCheck and the SEC's adviser search show licences and complaints; the CFP Board lists who holds its certification.",
];

export function proSignals(p: Profile): ProSignal[] {
  const out: ProSignal[] = [];
  const cf = cashFlow(p);
  const gross = p.income.grossAnnual || p.income.monthlyNet * 12;
  const unsecured = p.debts.filter((d) => d.balance > 0 && (d.kind === "card" || d.kind === "personal"));
  const unsecuredTotal = unsecured.reduce((s, d) => s + d.balance, 0);

  // ---------- debt that payoff math won't fix ----------
  const short = cf.income > 0 && cf.surplus < 0 && cf.debtMinimums > 0;
  const heavy = gross > 0 && unsecuredTotal >= UNSECURED_DEBT_SHARE * gross;
  if (short || heavy)
    out.push({
      id: "debt",
      kind: "credit_counselor",
      level: "now",
      title: "Talk to a nonprofit credit counselor",
      why: short
        ? `Your minimum payments and spending come to ${dollars(-cf.surplus)} a month more than you take home. A plan made with a counselor can lower rates or payments in ways an app can't.`
        : `Card and personal loan balances of ${dollars(unsecuredTotal)} are more than half your yearly pay. A counselor can look at options like a debt management plan, which can lower interest rates.`,
      who: "A nonprofit credit counseling agency, ideally a member of the National Foundation for Credit Counseling (NFCC).",
      cost: "The first session is usually free. A debt management plan, if you choose one, usually has a small monthly fee, which many states limit.",
      how: [
        "Look for nonprofit status and NFCC membership.",
        "Be wary of anyone who charges before doing anything, promises to settle debts for less, or tells you to stop paying creditors: that's debt settlement, not counseling, and it can damage your credit.",
      ],
    });

  // ---------- federal student loans: free help, don't pay for it ----------
  const student = p.debts.filter((d) => d.kind === "student" && d.balance > 0).reduce((s, d) => s + d.balance, 0);
  if (student >= BIG_STUDENT_DEBT)
    out.push({
      id: "student",
      kind: "loan_servicer",
      level: "consider",
      title: "Get free help with your student loans",
      why: `With ${dollars(student)} in student loans, the repayment plan you're on matters a lot. If they're federal loans, income-driven plans and forgiveness programs can change what you pay.`,
      who: "Your federal loan servicer and the Federal Student Aid site (studentaid.gov). For private loans, the lender.",
      cost: "Free. Nobody needs to be paid to enroll you in a federal plan or apply for forgiveness.",
      how: [
        "Companies that charge to 'consolidate' or 'forgive' federal loans are charging for free paperwork, and some are scams.",
        "Ask your employer too: some plans now match student loan payments.",
      ],
    });

  // ---------- taxes that go beyond a W-2 ----------
  const taxReasons = [
    p.about.incomeStability === "variable" ? "pay that varies (if any of it is freelance or contract work, you may owe quarterly estimated tax)" : "",
    p.jobChange && (p.jobChange.leaving.oldPlanBalance ?? 0) > 0 ? "an old 401(k) you may move" : "",
    (p.benefits.educationPaid ?? 0) > 0 && (p.benefits.qualifyingChildren ?? 0) > 0 ? "education credits and children in the same return" : "",
  ].filter(Boolean);
  if (taxReasons.length)
    out.push({
      id: "tax",
      kind: "tax_pro",
      level: "consider",
      title: "Have a tax professional prepare this year's return",
      why: `This year includes ${taxReasons.join(", and ")}. Each is easy to get wrong in tax software, and Owed only estimates.`,
      who: "An enrolled agent (licensed by the IRS) or a CPA. A paid preparer must have an IRS Preparer Tax Identification Number (PTIN).",
      cost: "Usually a flat fee for a return; ask before you start. If your income is moderate, IRS-sponsored VITA sites prepare returns free.",
      how: ["Never use a preparer who won't sign the return or who bases the fee on the size of your refund."],
    });

  // ---------- one-time decisions about a lot of money ----------
  const oldPlan = p.jobChange?.leaving.oldPlanBalance ?? 0;
  const invested = p.accounts.filter((a) => a.type !== "cash").reduce((s, a) => s + a.balance, 0);
  if (oldPlan >= BIG_DECISION || invested >= 2 * BIG_DECISION)
    out.push({
      id: "planner",
      kind: "planner",
      level: "consider",
      title: "Consider a one-time session with a fee-only planner",
      why:
        oldPlan >= BIG_DECISION
          ? `Moving ${dollars(oldPlan)} from your old 401(k) is a one-time choice with tax rules and fees that last for years. Owed describes the options but won't pick one.`
          : `You have ${dollars(invested)} invested. Owed shows the numbers but doesn't advise on investments; a planner can review how it's set up.`,
      who: "A fee-only financial planner who acts as a fiduciary. Many work by the hour or for a flat project fee.",
      cost: "Hourly or a flat fee for one plan, agreed up front. You don't need an ongoing percentage-of-assets arrangement for a single decision.",
      how: VETTING,
    });

  // ---------- someone depends on you ----------
  if (p.about.dependents > 0)
    out.push({
      id: "will",
      kind: "estate_attorney",
      level: "consider",
      title: "Make a will that names a guardian",
      why: `You have ${p.about.dependents === 1 ? "someone" : `${p.about.dependents} people`} depending on you. Only a will can name who would care for a child, and without one, state law decides who inherits.`,
      who: "An estate planning attorney. Simple wills are sometimes offered free through legal aid or as an employer benefit (check your benefits for a legal plan).",
      cost: "Often a flat fee for a simple will; ask before you start.",
      how: ["Also check the beneficiaries on your 401(k), IRA and any life insurance: they override a will."],
    });

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "now" ? -1 : 1));
}

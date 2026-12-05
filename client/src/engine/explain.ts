import type { OpportunityCode } from "./moneyFound";
import { EDUCATION_CREDITS, EITC_2026, SAVERS_CREDIT_2026, TBILL_3M, type Dated } from "./reference";

/**
 * "Why this works": the idea behind each move, in two or three plain sentences, so the user
 * learns it once, next to their own number. General information only (GUARDRAILS G-9): it
 * explains how a rule or product type works, never which product to choose or what to buy.
 */
export const WHY: Record<OpportunityCode, string> = {
  F1: "Your employer adds money to your 401(k) only when you put money in, up to a limit. Contributing less than that limit means turning down part of your pay: the match arrives the moment you contribute, before any investment growth.",
  F2: "Checking and some savings accounts pay little or nothing, while insured savings accounts can pay close to the rate the government pays to borrow (the Treasury bill rate). On money you won't need this month, the gap is interest you could be earning.",
  F3: "Card interest compounds: each month's interest joins the balance and is charged interest too. Every extra dollar paid on the highest-rate debt stops costing you that rate, which is why paying it down first saves the most.",
  F4: "The government adds a credit when people with moderate incomes save for retirement: up to half of what they put in, depending on income. It isn't automatic; you claim it on your tax return.",
  F5: "Some employers put money into a Health Savings Account, but only once you open one. What's deposited is yours to keep, even if you change jobs, and it can pay for medical costs without tax.",
  F6: "Small monthly charges are easy to forget because they never ask again. Cancelling stops every future month at once, and a charge that continues after you cancel is money you can usually get back.",
  F7: "When a bank, employer or company can't reach you, it has to send the money to the state, which holds it until you claim it. Searching and claiming are free on the official sites; you never need to pay a finder.",
  F11: "Since 2024, a 401(k) can treat your student loan payments as if they were contributions and match them. You're already making the payments, so the match comes without changing your take-home pay.",
  F12: "The Earned Income Tax Credit pays working people with low to moderate income, more with children. It's refundable, so you get it even if you owe no tax, but only if you file and claim it, which eligible people often miss in a year their income or family changed.",
  F13: "Two tax credits pay back part of what you spend on college or job training. A credit cuts your tax dollar for dollar, which is worth more than a deduction, and the American Opportunity credit can pay out even if you owe no tax.",
  F15: "Leaving a job can cost money that's already nearly yours: match that vests on a date after you go, and FSA money that's usually lost on your last day. A little timing, or a few appointments before you leave, keeps it.",
  F14: "Most bank fees come from things you can often avoid: a balance below a minimum, an overdraft, another bank's ATM. Banks can't charge overdraft fees on debit card or ATM transactions unless you opted in, and you can opt out.",
};

export interface Source {
  text: string;
  /** Read from the official source; false = secondary, not yet checked. */
  verified: boolean;
  checked?: string;
}

const fromDated = (d: Dated<unknown>, checked = "2026-12-05"): Source => ({
  text: d.source.replace(/; read \d{4}-\d{2}-\d{2}$/, ""),
  verified: d.retrieved === "primary",
  ...(d.retrieved === "primary" ? { checked } : {}),
});

/**
 * The official rule behind a move's number or steps, shown on the move itself. Moves that rest
 * only on the user's own figures (their match formula, their balances) have none.
 */
export const SOURCES: Partial<Record<OpportunityCode, Source>> = {
  F2: fromDated(TBILL_3M),
  F4: fromDated(SAVERS_CREDIT_2026),
  F6: { text: "Fair Credit Billing Act, 15 U.S.C. §1666 (correction of billing errors on credit accounts)", verified: true, checked: "2026-12-05" },
  F7: { text: "U.S. Department of Labor Retirement Savings Lost and Found; NAUPA state programs", verified: true, checked: "2026-12-05" },
  F11: { text: "SECURE 2.0 Act §110: an employer contribution made on account of a student loan payment counts as a matching contribution (26 U.S.C. §401(m)(4)(A)(iii), (m)(13)); plan years from 2024", verified: true, checked: "2026-12-05" },
  F12: fromDated(EITC_2026),
  F13: fromDated(EDUCATION_CREDITS),
  F14: { text: "Regulation E, 12 CFR §1005.17 (overdraft opt-in for ATM and one-time debit card transactions)", verified: true, checked: "2026-12-05" },
};

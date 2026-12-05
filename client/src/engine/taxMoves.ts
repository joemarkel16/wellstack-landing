import { DEFERRAL_LIMIT_2026, EDUCATION_CREDITS, EITC_2026, STANDARD_DEDUCTION_2026, WITHHOLDING_ESTIMATOR, type QualifyingChildren } from "./reference";
import type { InfoItem, Opportunity, OpportunityCode, Question } from "./moneyFound";
import type { Profile } from "./types";

/**
 * Tax money people leave behind: the Earned Income Tax Credit (F12) and the education credits
 * (F13), plus a note on withholding that is never counted.
 *
 * The same honesty rules as the rest of Money Found apply. In particular:
 *  - Counterfactual: the EITC is counted only if last year's return didn't include it, because
 *    tax software usually claims it for people who file. The education credits are counted the
 *    way the Saver's Credit is, with a note to set them aside if they're claimed already.
 *  - Conservative: the IRS tables work in $50 bands; we take the band edge that gives the lower
 *    credit. Joint filers must give household income, since a spouse's pay can't be guessed.
 *  - No double counting: non-refundable credits share one estimate of income tax, used first
 *    by the education credits and then by the Saver's Credit, the order of Schedule 3.
 *
 * General tax information, not tax advice (G-9).
 */

const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const statusName = (s: Profile["benefits"]["filingStatus"]) => s.replace("_", " ");

/** Pay from the job with the workplace plan: all of gross pay unless the user said otherwise. */
export function planPay(p: Profile): number {
  const g = p.income.grossAnnual;
  const v = p.retirement.planPayAnnual;
  return v !== undefined && v > 0 ? (g > 0 ? Math.min(v, g) : v) : g;
}

/** The user's own pre-tax plan contributions a year, never above the §402(g) limit. */
export function ownDeferral(p: Profile): number {
  return Math.min(DEFERRAL_LIMIT_2026.value, Math.max(0, (p.retirement.contributionPct / 100) * planPay(p)));
}

/** Wages after pre-tax 401(k) contributions: what box 1 of a W-2 roughly shows. */
export function wagesEstimate(p: Profile): number {
  return Math.max(0, p.income.grossAnnual - ownDeferral(p));
}

/** Adjusted gross income: as entered, or wages after 401(k) contributions. */
export function estimatedAgi(p: Profile): number {
  return p.benefits.agi > 0 ? p.benefits.agi : wagesEstimate(p);
}

/** Conservative federal income tax estimate: everything above the standard deduction at 10%. */
export function taxFloor(p: Profile): number {
  return Math.max(0, estimatedAgi(p) - STANDARD_DEDUCTION_2026.value[p.benefits.filingStatus]) * 0.1;
}

/** Joint filers: a spouse's income can't be guessed, so ask for the household's. */
function needsHouseholdIncome(p: Profile, code: OpportunityCode, questions: Question[]): boolean {
  if (p.benefits.filingStatus !== "married_joint" || p.benefits.agi > 0) return false;
  if (!questions.some((q) => q.ref === "agi"))
    questions.push({ code, ref: "agi", prompt: "You file jointly: about what is your household's income this year, including your spouse's?" });
  return true;
}

// ---------- F12: Earned Income Tax Credit ----------

/**
 * The 2026 credit for `kids` qualifying children (3 = three or more). Phase-in on earned income,
 * phase-out on the greater of AGI and earned income (IRC §32(a)(2)). Rounded down.
 */
export function eitcAmount(kids: QualifyingChildren, earned: number, agi: number, status: Profile["benefits"]["filingStatus"]): number {
  const t = EITC_2026.value;
  const k = status === "married_joint" ? "married_joint" : "other";
  const inEarned = Math.floor(Math.max(0, earned) / 50) * 50;
  const outIncome = Math.ceil(Math.max(agi, earned, 0) / 50) * 50;
  if (outIncome >= t.phaseOutEnd[k][kids]) return 0;
  const phaseIn = Math.min(t.maxCredit[kids], inEarned * t.phaseInRate[kids]);
  const reduction = Math.max(0, outIncome - t.phaseOutStart[k][kids]) * t.phaseOutRate[kids];
  return Math.max(0, Math.floor(phaseIn - reduction));
}

export function f12(p: Profile, questions: Question[]): Opportunity | null {
  const b = p.benefits;
  const t = EITC_2026.value;
  if (b.studentOrDependent || p.income.grossAnnual <= 0 || b.eitcLastYear === "yes") return null;
  const earned = wagesEstimate(p);
  const k = b.filingStatus === "married_joint" ? "married_joint" : "other";
  // Above the highest end point (three or more children) the answer can't change: ask nothing.
  if (earned >= t.phaseOutEnd[k][3]) return null;
  if (needsHouseholdIncome(p, "F12", questions)) return null;
  if (estimatedAgi(p) >= t.phaseOutEnd[k][3]) return null;
  if (b.qualifyingChildren === undefined) {
    questions.push({ code: "F12", ref: "children", prompt: "How many children lived with you for more than half of this year?" });
    return null;
  }
  const kids = b.qualifyingChildren;
  if (kids === 0 && (p.about.age < t.noChildAge.min || p.about.age >= t.noChildAge.maxExclusive)) return null;
  const agi = estimatedAgi(p);
  const amount = eitcAmount(kids, earned, agi, b.filingStatus);
  if (amount < 1) return null;
  if (b.eitcLastYear === undefined) {
    questions.push({ code: "F12", ref: "last_year", prompt: "Did last year's tax return include the Earned Income Tax Credit?" });
    return null;
  }
  const childText = kids === 0 ? "no qualifying children" : kids === 3 ? "three or more qualifying children" : `${kids} qualifying ${kids === 1 ? "child" : "children"}`;
  return {
    key: "F12",
    code: "F12",
    title: "Claim the Earned Income Tax Credit",
    doneTitle: "Claimed the Earned Income Tax Credit",
    amount,
    cadence: "one_time",
    effort: "15 minutes",
    confidence: "medium",
    steps: [
      `When you file your ${t.taxYear} return, claim the EITC${kids ? ", listing each child on Schedule EIC" : ""}. It's refundable: you get it even if you owe no tax.`,
      "Free help: IRS Free File, or a VITA site, where IRS-certified volunteers prepare returns for free.",
      "Not sure you qualify? The EITC Assistant on irs.gov checks it question by question.",
      "If you qualified in earlier years and didn't claim it, you can generally still claim it for up to three years back by amending those returns. We don't count that here.",
      "Mark this done once your return is filed.",
    ],
    assumptions: [
      `Earned income about ${dollars(earned)} (pay after 401(k) contributions)${agi !== earned ? `, adjusted gross income ${dollars(agi)}` : ""}, filing ${statusName(b.filingStatus)}.`,
      `${childText[0].toUpperCase()}${childText.slice(1)}, as you told us. A qualifying child generally lived with you more than half the year and was under 19, or under 24 and a full-time student, or any age if permanently disabled.`,
      `Investment income under ${dollars(t.investmentIncomeLimit)} for the year, and a valid Social Security number for you and each child listed.`,
      "You said last year's return didn't include it. If your tax software would claim it anyway, it isn't extra money: set this aside.",
      `${EITC_2026.source}. Where the IRS table rounds, we take the lower figure.`,
      "General tax information, not tax advice.",
    ],
    guardrail: "Tax info: general and statutory only (G-9)",
    status: "identified",
  };
}

// ---------- F13: education credits ----------

/** Share of the credit left after the income phase-out (1 = full, 0 = none). */
function phaseOutShare(magi: number, status: Profile["benefits"]["filingStatus"]): number {
  const { from, to } = EDUCATION_CREDITS.value.phaseOut[status];
  return Math.min(1, Math.max(0, (to - magi) / (to - from)));
}

/**
 * The education credit and the part of it that uses up income tax (non-refundable), so the
 * Saver's Credit can't count the same tax again. `taxLeft` is the income tax still available.
 */
export function f13(p: Profile, questions: Question[], taxLeft: number): { o: Opportunity | null; taxUsed: number } {
  const none = { o: null, taxUsed: 0 };
  const b = p.benefits;
  const e = EDUCATION_CREDITS.value;
  if (b.studentOrDependent || p.income.grossAnnual <= 0) return none;
  // Above the end of the phase-out, nothing to ask.
  if (wagesEstimate(p) >= e.phaseOut[b.filingStatus].to) return none;
  if (b.educationPaid === undefined) {
    questions.push({ code: "F13", ref: "paid", prompt: "Did you pay college or job-training tuition this year, for you, a spouse or a child? About how much?" });
    return none;
  }
  if (b.educationPaid <= 0) return none;
  if (needsHouseholdIncome(p, "F13", questions)) return none;
  if (b.educationFirstFour === undefined) {
    questions.push({ code: "F13", ref: "first_four", prompt: "Is that for one of the first four years of college, studying at least half-time?" });
    return none;
  }
  const paid = b.educationPaid;
  const magi = estimatedAgi(p);
  const share = phaseOutShare(magi, b.filingStatus);
  if (share <= 0) return none;
  const aotc = b.educationFirstFour;
  let refundable = 0;
  let nonrefundable: number;
  if (aotc) {
    const credit = (Math.min(paid, e.aotc.fullOn) + 0.25 * Math.min(Math.max(paid - e.aotc.fullOn, 0), e.aotc.quarterOn)) * share;
    refundable = credit * e.aotc.refundableShare;
    nonrefundable = Math.min(credit - refundable, Math.max(0, taxLeft));
  } else {
    nonrefundable = Math.min(e.llc.rate * Math.min(paid, e.llc.expenseCap) * share, Math.max(0, taxLeft));
  }
  const amount = Math.floor(refundable + nonrefundable);
  if (amount < 1) return none;
  const name = aotc ? "American Opportunity Tax Credit" : "Lifetime Learning Credit";
  return {
    taxUsed: nonrefundable,
    o: {
      key: "F13",
      code: "F13",
      title: `Claim the ${name}`,
      doneTitle: `Claimed the ${name}`,
      amount,
      cadence: "one_time",
      effort: "15 minutes",
      confidence: "medium",
      steps: [
        "Get Form 1098-T from the school; most send it by January 31.",
        `Claim the ${name} on Form 8863 with your tax return.`,
        "Count only tuition and required fees, minus any grants or scholarships. Money from a 529 plan or employer tuition help can't be counted twice.",
        "Mark this done once your return is filed.",
      ],
      assumptions: [
        `${dollars(paid)} of tuition and required fees paid this year, as you entered, for one student.`,
        aotc
          ? `American Opportunity: 100% of the first ${dollars(e.aotc.fullOn)} and 25% of the next ${dollars(e.aotc.quarterOn)}; ${Math.round(e.aotc.refundableShare * 100)}% of it is paid even if you owe no tax. A student can get it for four tax years at most.`
          : `Lifetime Learning: ${Math.round(e.llc.rate * 100)}% of up to ${dollars(e.llc.expenseCap)} of expenses, and only up to the income tax you owe. It isn't limited to degree programs.`,
        `Income about ${dollars(magi)}, filing ${statusName(b.filingStatus)}. The credit shrinks between ${dollars(e.phaseOut[b.filingStatus].from)} and ${dollars(e.phaseOut[b.filingStatus].to)}${share < 1 ? `; you're inside that range, so we count ${Math.round(share * 100)}% of it` : ""}.`,
        "The part that reduces tax is capped at a low estimate of your income tax, shared with any other credit we count.",
        "Only one education credit per student per year, and not if someone else claims you as a dependent. If you already claim it each year, set this aside.",
        `${EDUCATION_CREDITS.source}.`,
        "General tax information, not tax advice.",
      ],
      guardrail: "Tax info: general and statutory only (G-9)",
      status: "identified",
    },
  };
}

// ---------- withholding: information only ----------

/** A refund is the user's own money coming back late, so it is explained, never counted. */
export function withholdingInfo(p: Profile): InfoItem[] {
  if (p.income.grossAnnual <= 0) return [];
  return [
    {
      key: "withholding",
      title: "Your tax refund is your own money",
      amount: 0,
      detail: `A refund is tax you overpaid during the year, returned without interest. The IRS Tax Withholding Estimator (${WITHHOLDING_ESTIMATOR.replace("https://", "")}) shows whether your paycheck withholding fits; the IRS suggests checking each January and after a big life change. We don't count a refund as money found: it's yours either way, and only the timing changes.`,
    },
  ];
}

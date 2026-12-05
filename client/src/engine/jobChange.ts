import type { Opportunity } from "./moneyFound";
import { DEFERRAL_LIMIT_2026, daysBetween, WITHHOLDING_ESTIMATOR } from "./reference";
import type { FoundEntry, JobChange, Profile } from "./types";

/**
 * Changing jobs: the moment young professionals leak the most money at once. Two leaks have a
 * dollar figure the user can give us, so they become moves (F15): match that vests just after
 * the last day, and a health FSA balance that is usually lost on leaving. Everything else is a
 * checklist of general information. The old 401(k)'s options are described and never
 * recommended (as with F7). Pure.
 */

/** How far past the last day a vesting date can be and still be worth timing around. */
export const VESTING_WINDOW_DAYS = 120;

const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const day = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function startJobChange(today: string): JobChange {
  return { startedAt: today, leaving: {}, joining: {}, done: [] };
}

export function jobChangeOpportunities(p: Profile, today: string): Opportunity[] {
  const jc = p.jobChange;
  // Still shown after switching to the new job, until the old job's last day has passed:
  // switching early must not hide money that's still at stake.
  if (!jc) return [];
  const { lastDay, unvestedMatch, vestDate, fsaBalance } = jc.leaving;
  const out: Opportunity[] = [];
  if (unvestedMatch && unvestedMatch > 0 && vestDate && lastDay && lastDay >= today && vestDate > lastDay && daysBetween(lastDay, vestDate) <= VESTING_WINDOW_DAYS) {
    out.push({
      key: "F15:vesting",
      code: "F15",
      title: `Keep ${dollars(unvestedMatch)} of match that vests ${day(vestDate)}`,
      doneTitle: `Kept ${dollars(unvestedMatch)} of match by timing your last day`,
      amount: Math.round(unvestedMatch),
      cadence: "one_time",
      effort: "15 minutes",
      confidence: "medium",
      steps: [
        `Ask HR or the plan to confirm the date and the amount: ${dollars(unvestedMatch)} becomes yours on ${day(vestDate)}.`,
        `A last day on or after ${day(vestDate)} keeps it. Your last day is ${day(lastDay)}, ${daysBetween(lastDay, vestDate)} days short.`,
        "Weigh it against the new job: a later start can delay the first paycheck and the new match. Your call.",
      ],
      assumptions: [
        `Unvested match ${dollars(unvestedMatch)} and vesting date ${day(vestDate)}, as you entered them from your plan.`,
        "Most plans vest on service dates; some count hours or years differently. The plan's vesting schedule is what counts.",
        "Captured when your last day is on or after the vesting date.",
      ],
      guardrail: "M1 (counsel): plan feature, no employment advice",
      status: "identified",
    });
  }
  if (fsaBalance && fsaBalance > 0 && (lastDay ? lastDay >= today : !jc.appliedAt)) {
    out.push({
      key: "F15:fsa",
      code: "F15",
      title: `Use your ${dollars(fsaBalance)} FSA before you leave`,
      doneTitle: `Used your FSA before leaving`,
      amount: Math.round(fsaBalance),
      cadence: "one_time",
      effort: "1 hour",
      confidence: "medium",
      steps: [
        `Spend it on eligible costs before ${lastDay ? day(lastDay) : "your last day"}: appointments, prescriptions, glasses or contacts, a dental visit.`,
        "Ask whether your plan has a run-out period: time after leaving to submit receipts for costs from before you left.",
        "A health FSA can often be spent up to your full yearly election even if you haven't paid all of it in yet.",
      ],
      assumptions: [
        `${dollars(fsaBalance)} unspent, as you entered it.`,
        "Health FSA money not used by your last day is usually lost, unless you continue it through COBRA. Plans differ: check yours.",
        "Counted once, when you mark it done.",
      ],
      guardrail: "Tax info (G-9)",
      status: "identified",
    });
  }
  return out;
}

/** True when the profile shows a job-change move was taken. */
export function jobChangeConfirmed(key: string, p: Profile): boolean {
  const l = p.jobChange?.leaving;
  if (key === "F15:vesting") return !!(l?.lastDay && l.vestDate && l.lastDay >= l.vestDate);
  return false;
}

export interface ChecklistItem {
  id: string;
  when: "before" | "after";
  title: string;
  detail: string;
  done: boolean;
  /** "apply": the item is done by switching Owed to the new job. */
  action?: "apply";
}

export function jobChangeChecklist(p: Profile): ChecklistItem[] {
  const jc = p.jobChange;
  if (!jc) return [];
  const { leaving: l, joining: j } = jc;
  const old = l.employer || "your old employer";
  const neu = j.employer || "the new job";
  const items: Omit<ChecklistItem, "done">[] = [];

  // ---------- before the last day ----------
  if (l.unvestedMatch === undefined)
    items.push({
      id: "vesting",
      when: "before",
      title: "Check how much of your match has vested",
      detail: "Your plan's website or statement shows a vested balance. Match that hasn't vested stays behind when you leave, so if some vests soon, the date of your last day can be worth money. Add it above and we'll work it out.",
    });
  if (l.fsaBalance === undefined)
    items.push({
      id: "fsa",
      when: "before",
      title: "Check for a health FSA balance",
      detail: "Health FSA money is usually lost when you leave. If you have one, add the balance above and we'll count it.",
    });
  items.push({
    id: "records",
    when: "before",
    title: "Save your last pay stub and benefits statements",
    detail: `They show your 401(k) contributions for the year and what you had at ${old}, which you'll want for taxes and for the yearly limit.`,
  });
  items.push({
    id: "health",
    when: "before",
    title: "Line up health coverage between jobs",
    detail: `Check when ${neu}'s coverage starts. You generally have 60 days to elect COBRA from the old plan, and it covers you from the day the old coverage ended, so a short gap can be covered only if you need it.`,
  });
  if (p.benefits.hsaOpened)
    items.push({ id: "hsa", when: "before", title: "Your HSA comes with you", detail: "An HSA is yours, not your employer's. Nothing to do except update the new employer if they deposit into it." });

  // ---------- after starting ----------
  const own = (p.retirement.contributionPct / 100) * p.income.grossAnnual;
  const needs = j.matchUpToPct;
  items.push({
    id: "enroll",
    when: "after",
    title: `Enroll in ${neu}'s 401(k)`,
    detail: [
      needs ? `The match needs ${needs}% of pay.` : "Find the match formula on the benefits site.",
      j.autoEnrollPct !== undefined && needs && j.autoEnrollPct < needs
        ? `You'd be enrolled automatically at ${j.autoEnrollPct}%, below that, so the default leaves match unclaimed.`
        : "Some plans make you wait before you can join or before the match starts; note the date.",
    ].join(" "),
  });
  items.push({
    id: "old-plan",
    when: "after",
    title: `Decide what to do with the 401(k) at ${old}`,
    detail: [
      l.oldPlanBalance ? `It holds about ${dollars(l.oldPlanBalance)}.` : "",
      "You can usually leave it, move it into the new plan if it accepts transfers, or roll it into an IRA. Compare fees and investment choices; we don't recommend one.",
      "Taking it as cash before age 59½ usually means income tax plus a 10% additional tax. A plan can also move a small balance out without asking, so don't leave it unattended.",
    ]
      .filter(Boolean)
      .join(" "),
  });
  if (own >= DEFERRAL_LIMIT_2026.value / 2)
    items.push({
      id: "limit",
      when: "after",
      title: "Watch the yearly contribution limit",
      detail: `The ${dollars(DEFERRAL_LIMIT_2026.value)} limit for 2026 is per person, not per employer. Contributing to both plans this year? Keep the total under it; each plan only sees its own.`,
    });
  items.push({
    id: "w4",
    when: "after",
    title: "Fill in a W-4 for the new employer",
    detail: `Two jobs in one year can throw withholding off. The IRS Tax Withholding Estimator (${WITHHOLDING_ESTIMATOR.replace("https://", "")}) accounts for both.`,
  });
  if (p.debts.some((d) => d.kind === "student" && d.balance > 0))
    items.push({ id: "slm", when: "after", title: "Ask whether the new plan matches student loan payments", detail: "Many plans can now. If it does, your loan payments can earn match without changing your take-home pay." });
  if (j.hsaOffered)
    items.push({ id: "hsa-new", when: "after", title: "Ask whether the employer deposits into an HSA", detail: "Some do, but only once you open one or give them your HSA's details." });
  items.push({
    id: "apply",
    when: "after",
    title: "Switch Owed to the new job",
    detail: "Moves your old plan to its own line and starts the match, HSA and student-loan questions fresh for the new employer.",
    action: "apply",
  });

  return items.map((i) => ({ ...i, done: i.action === "apply" ? !!jc.appliedAt : jc.done.includes(i.id) }));
}

/** Moves whose answers belong to the old employer. */
const EMPLOYER_CODES = ["F1", "F5", "F11"];

/**
 * Switch Owed's numbers to the new job:
 *  - workplace plans are renamed to the old employer, so they stay in Worth but read as the past;
 *  - contribution, match and the employer-specific benefit answers start fresh;
 *  - the old employer's Money Found entries are kept under a new key, so what was captured keeps
 *    counting and the new job's match isn't mistaken for it.
 */
export function applyNewJob(p: Profile, today: string): Profile {
  const jc = p.jobChange;
  if (!jc || jc.appliedAt) return p;
  const old = jc.leaving.employer?.trim();
  const j = jc.joining;
  const tag = `prev-${jc.startedAt}`;
  const accounts = p.accounts.map((a) =>
    (a.kind === "401k" || a.kind === "403b") && old && !a.name.includes(old) ? { ...a, name: `${a.kind === "403b" ? "403(b)" : "401(k)"} at ${old}` } : a,
  );
  const found: FoundEntry[] = p.found.map((e) => (EMPLOYER_CODES.includes(e.key) ? { ...e, key: `${e.key}:${tag}` } : e));
  const tiers = j.matchRate && j.matchUpToPct ? [{ rate: j.matchRate, upToPct: j.matchUpToPct }] : [];
  return {
    ...p,
    accounts,
    found,
    income: j.salary && j.salary > 0 ? { ...p.income, grossAnnual: j.salary } : p.income,
    retirement: { ...p.retirement, contributionPct: j.autoEnrollPct ?? 0, matchTiers: tiers, employerMatchPct: 0 },
    benefits: {
      ...p.benefits,
      hsaEligible: j.hsaOffered ?? p.benefits.hsaEligible,
      employerHsaAnnual: 0,
      hsaNoEmployerDeposit: undefined,
      studentLoanMatch: undefined,
      studentLoanMatchEnrolled: undefined,
    },
    jobChange: { ...jc, appliedAt: today },
  };
}

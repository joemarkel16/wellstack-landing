import { extraContributionForTarget, simulateRetirement, type SimResult } from "./simulation";
import type { Debt, Goal, Profile } from "./types";

/**
 * WellStack's planning engine. Pure, deterministic functions that run entirely
 * on-device, so plaintext financial data never needs to leave the browser.
 *
 * The guidance follows a common "order of operations" [R1] (a convention, not research):
 *   1. Stop the bleeding (negative cash flow)
 *   2. Starter emergency fund (1 month of essentials)
 *   3. Capture the full employer match (a 100% return on matched dollars, before vesting)
 *   4. Pay off high-interest debt (APR ≥ 8%)
 *   5. Full emergency fund (3–6 months)
 *   6. Retirement on track (simulated success ≥ 85%)
 *   7. Goals, then moderate-rate debt and taxable investing
 * It is educational guidance, not individualized regulated advice.
 *
 * Every constant below is either derived or a labelled judgment call; the
 * evidence for each is in docs/ADVICE_EVIDENCE.md (rule IDs in brackets).
 */

/** [R4] Judgment call: roughly the historical real return of a stock-heavy portfolio. */
export const HIGH_INTEREST_APR = 8;
/** [R6] Bengen (1994): 4% initial withdrawal survived every 30-yr US history window tested. Shown for context only. */
export const SAFE_WITHDRAWAL_RATE = 0.04;
/** [R6] Industry convention (incl. employer match); used only as a comparison benchmark. */
export const TARGET_RETIREMENT_SAVINGS_RATE = 0.15;
/** [R6] Judgment call: success probability a plan must reach to count as "on track". */
export const TARGET_SUCCESS = 0.85;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- cash flow ----------

export interface CashFlow {
  income: number;
  needs: number;
  wants: number;
  debtMinimums: number;
  /** Money left after spending and minimum debt payments (before extra saving). */
  surplus: number;
  /** Share of take-home pay going to needs + required debt payments. */
  needsShare: number;
  wantsShare: number;
  surplusShare: number;
}

export function cashFlow(p: Profile): CashFlow {
  const income = Math.max(0, p.income.monthlyNet);
  const needs = sum(p.expenses.filter((e) => e.kind === "need").map((e) => e.monthly));
  const wants = sum(p.expenses.filter((e) => e.kind === "want").map((e) => e.monthly));
  const debtMinimums = sum(p.debts.filter((d) => d.balance > 0).map((d) => d.minPayment));
  const surplus = income - needs - wants - debtMinimums;
  const share = (x: number) => (income > 0 ? x / income : 0);
  return {
    income,
    needs,
    wants,
    debtMinimums,
    surplus,
    needsShare: share(needs + debtMinimums),
    wantsShare: share(wants),
    surplusShare: share(surplus),
  };
}

// ---------- emergency fund ----------

export interface EmergencyFund {
  liquid: number;
  essentialMonthly: number;
  monthsCovered: number;
  targetMonths: number;
  target: number;
  starterTarget: number;
  gap: number;
}

export function emergencyFund(p: Profile): EmergencyFund {
  const cf = cashFlow(p);
  const liquid = sum(p.accounts.filter((a) => a.type === "cash").map((a) => a.balance));
  const essentialMonthly = cf.needs + cf.debtMinimums;
  // More cushion for variable income or people who depend on you.
  // [R2] Judgment call: 3 months, +3 variable income, +1 dependents, cap 9.
  let targetMonths = 3;
  if (p.about.incomeStability === "variable") targetMonths += 3;
  if (p.about.dependents > 0) targetMonths += 1;
  targetMonths = Math.min(targetMonths, 9);
  const target = essentialMonthly * targetMonths;
  return {
    liquid,
    essentialMonthly,
    monthsCovered: essentialMonthly > 0 ? liquid / essentialMonthly : liquid > 0 ? Infinity : 0,
    targetMonths,
    target,
    starterTarget: essentialMonthly,
    gap: Math.max(0, target - liquid),
  };
}

// ---------- debt payoff ----------

export type DebtStrategy = "avalanche" | "snowball";

export interface DebtPlan {
  strategy: DebtStrategy;
  months: number;
  totalInterest: number;
  totalPaid: number;
  /** Debts in the order they are fully paid off. */
  payoffOrder: { id: string; name: string; month: number }[];
  /** Total remaining balance at the end of each month (index 0 = start). */
  balances: number[];
  /** True if payments can never clear the debt (payment ≤ interest). */
  neverPaysOff: boolean;
}

const MAX_MONTHS = 600;

/**
 * Simulate paying off debts with minimum payments plus `extraMonthly`, rolling
 * each freed-up minimum into the next target ("debt snowball/avalanche").
 */
/** [R5] Avalanche minimizes interest (property-tested); snowball offered for motivation. */
export function planDebtPayoff(debts: Debt[], extraMonthly: number, strategy: DebtStrategy): DebtPlan {
  const live = debts
    .filter((d) => d.balance > 0)
    .map((d) => ({ ...d, remaining: d.balance }));
  const order = [...live].sort((a, b) =>
    strategy === "avalanche" ? b.apr - a.apr || a.balance - b.balance : a.balance - b.balance || b.apr - a.apr,
  );
  const budget = sum(live.map((d) => d.minPayment)) + Math.max(0, extraMonthly);
  const balances = [sum(live.map((d) => d.remaining))];
  const payoffOrder: DebtPlan["payoffOrder"] = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let month = 0;

  while (live.some((d) => d.remaining > 0.005) && month < MAX_MONTHS) {
    month++;
    for (const d of live) {
      if (d.remaining <= 0) continue;
      const interest = d.remaining * (d.apr / 100 / 12);
      d.remaining += interest;
      totalInterest += interest;
    }
    let available = budget;
    // Minimums first…
    for (const d of live) {
      if (d.remaining <= 0) continue;
      const pay = Math.min(d.minPayment, d.remaining, available);
      d.remaining -= pay;
      available -= pay;
      totalPaid += pay;
    }
    // …then everything left goes to the priority debt, cascading down the list.
    for (const d of order) {
      const target = live.find((x) => x.id === d.id)!;
      if (target.remaining <= 0 || available <= 0) continue;
      const pay = Math.min(available, target.remaining);
      target.remaining -= pay;
      available -= pay;
      totalPaid += pay;
    }
    for (const d of live) {
      if (d.remaining <= 0.005 && !payoffOrder.some((p) => p.id === d.id)) {
        d.remaining = 0;
        payoffOrder.push({ id: d.id, name: d.name, month });
      }
    }
    balances.push(sum(live.map((d) => Math.max(0, d.remaining))));
    // Bail out early if balances are not shrinking at all.
    if (month > 24 && balances[month] >= balances[month - 12]) break;
  }

  const neverPaysOff = live.some((d) => d.remaining > 0.005);
  return {
    strategy,
    months: neverPaysOff ? Infinity : month,
    totalInterest: round2(totalInterest),
    totalPaid: round2(totalPaid),
    payoffOrder,
    balances,
    neverPaysOff,
  };
}

// ---------- retirement ----------

export interface RetirementOutlook {
  yearsToRetirement: number;
  currentBalance: number;
  /** Monthly saving incl. employer match and other accounts. */
  monthlyContribution: number;
  employerMonthly: number;
  /** Real annual withdrawal needed in retirement. */
  annualWithdrawal: number;
  sim: SimResult;
  onTrack: boolean;
  /** Extra monthly saving needed to reach TARGET_SUCCESS (0 if on track, Infinity if unreachable). */
  monthlyGap: number;
  /** Share of gross income being saved for retirement, including the match. */
  savingsRate: number;
  /** 4%-rule nest egg, shown only as a familiar reference point. */
  ruleOfThumbNestEgg: number;
}

/** Future value of a balance plus level monthly contributions (ordinary annuity). */
export function futureValue(present: number, monthly: number, annualRate: number, years: number) {
  const r = annualRate / 12;
  const n = Math.round(years * 12);
  if (n <= 0) return present;
  if (Math.abs(r) < 1e-12) return present + monthly * n;
  const g = Math.pow(1 + r, n);
  return present * g + monthly * ((g - 1) / r);
}

/** Monthly contribution needed to grow `present` into `target`. */
export function requiredMonthly(present: number, target: number, annualRate: number, years: number) {
  const r = annualRate / 12;
  const n = Math.round(years * 12);
  if (n <= 0) return Math.max(0, target - present);
  const g = Math.abs(r) < 1e-12 ? 1 : Math.pow(1 + r, n);
  const remaining = target - present * g;
  if (remaining <= 0) return 0;
  return Math.abs(r) < 1e-12 ? remaining / n : remaining / ((g - 1) / r);
}

// The simulation only depends on a few inputs; cache it so editing an expense
// (or typing in any unrelated field) doesn't re-run ~80ms of Monte Carlo.
const outlookCache = new Map<string, { sim: SimResult; gap: number }>();

export function retirementOutlook(p: Profile, paths = 2000): RetirementOutlook {
  const r = p.retirement;
  const years = Math.max(0, p.about.retirementAge - p.about.age);
  const currentBalance = sum(p.accounts.filter((a) => a.type === "retirement").map((a) => a.balance));
  const gross = Math.max(0, p.income.grossAnnual);
  const employeeMonthly = (gross * (r.contributionPct / 100)) / 12;
  const employerMonthly = (gross * (Math.min(r.contributionPct, r.employerMatchPct) / 100)) / 12;
  const monthlyContribution = employeeMonthly + employerMonthly + Math.max(0, r.otherMonthly);
  const annualWithdrawal = Math.max(0, r.desiredAnnualSpend - r.guaranteedIncome);
  const input = {
    age: p.about.age,
    retirementAge: p.about.retirementAge,
    planToAge: Math.max(r.planToAge, p.about.retirementAge + 1),
    startBalance: currentBalance,
    annualContribution: monthlyContribution * 12,
    annualWithdrawal,
    stockShare: Math.min(1, Math.max(0, r.stockPct / 100)),
  };
  const key = JSON.stringify([input, paths]);
  let cached = outlookCache.get(key);
  if (!cached) {
    const sim = simulateRetirement(input, paths);
    const gap = sim.successProbability >= TARGET_SUCCESS ? 0 : extraContributionForTarget(input, TARGET_SUCCESS) / 12;
    cached = { sim, gap };
    if (outlookCache.size > 50) outlookCache.delete(outlookCache.keys().next().value!);
    outlookCache.set(key, cached);
  }
  const { sim, gap } = cached;
  const onTrack = sim.successProbability >= TARGET_SUCCESS;
  return {
    yearsToRetirement: years,
    currentBalance,
    monthlyContribution,
    employerMonthly,
    annualWithdrawal,
    sim,
    onTrack,
    monthlyGap: gap,
    savingsRate: gross > 0 ? (monthlyContribution * 12) / gross : 0,
    ruleOfThumbNestEgg: annualWithdrawal / SAFE_WITHDRAWAL_RATE,
  };
}

// ---------- goals ----------

export interface GoalPlan {
  goal: Goal;
  monthsLeft: number;
  monthlyNeeded: number;
  progress: number;
}

export function goalPlans(goals: Goal[], today = new Date()): GoalPlan[] {
  return goals.map((goal) => {
    const end = new Date(goal.targetDate + "T00:00:00");
    const monthsLeft = Math.max(
      0,
      (end.getFullYear() - today.getFullYear()) * 12 + (end.getMonth() - today.getMonth()),
    );
    const remaining = Math.max(0, goal.target - goal.saved);
    return {
      goal,
      monthsLeft,
      monthlyNeeded: monthsLeft > 0 ? remaining / monthsLeft : remaining,
      progress: goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0,
    };
  });
}

// ---------- recommendations ----------

export type Priority = "critical" | "high" | "medium" | "low" | "done";

export interface Recommendation {
  id: string;
  priority: Priority;
  title: string;
  detail: string;
  /** Concrete next action. */
  action: string;
  /** Monthly dollars allocated to this step from the current surplus. Allocations never sum past the surplus. */
  monthly?: number;
  /** Monthly dollars the step needs in full, when more than is allocated. */
  needed?: number;
}

export interface Advice {
  cashFlow: CashFlow;
  emergency: EmergencyFund;
  retirement: RetirementOutlook;
  debt: { avalanche: DebtPlan; snowball: DebtPlan; highInterest: Debt[] };
  goals: GoalPlan[];
  recommendations: Recommendation[];
  /** 0–100 composite score. */
  score: number;
  netWorth: number;
}

const fmt = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function advise(p: Profile): Advice {
  const cf = cashFlow(p);
  const ef = emergencyFund(p);
  const rp = retirementOutlook(p);
  const highInterest = p.debts.filter((d) => d.balance > 0 && d.apr >= HIGH_INTEREST_APR).sort((a, b) => b.apr - a.apr);
  const extra = Math.max(0, cf.surplus);
  const debt = {
    avalanche: planDebtPayoff(p.debts, extra, "avalanche"),
    snowball: planDebtPayoff(p.debts, extra, "snowball"),
    highInterest,
  };
  const goals = goalPlans(p.goals);
  const recs: Recommendation[] = [];
  let free = Math.max(0, cf.surplus); // surplus not yet allocated by a higher-priority step

  if (cf.income <= 0) {
    recs.push({
      id: "add-income",
      priority: "high",
      title: "Add your income to get a plan",
      detail: "WellStack needs your monthly take-home pay to size every recommendation.",
      action: "Open Profile and enter your monthly net income and expenses.",
    });
  } else if (cf.surplus < 0) {
    recs.push({
      id: "negative-cash-flow",
      priority: "critical",
      title: `You're spending ${fmt(-cf.surplus)} more than you earn each month`,
      detail: `Needs and debt minimums take ${pct(cf.needsShare)} of take-home pay and wants take ${pct(cf.wantsShare)}. Closing this gap comes before any other goal.`,
      action:
        cf.wants >= -cf.surplus
          ? `Trim ${fmt(-cf.surplus)} from discretionary spending (currently ${fmt(cf.wants)}/mo).`
          : `Cutting all wants (${fmt(cf.wants)}) isn't enough — review fixed costs or raise income.`,
    });
  }

  // 2. Starter emergency fund [R1][R2]
  const starterGap = Math.max(0, ef.starterTarget - ef.liquid);
  if (ef.essentialMonthly > 0 && starterGap > 0) {
    const monthly = Math.min(free, starterGap);
    free -= monthly;
    recs.push({
      id: "starter-emergency",
      priority: "high",
      title: "Build a starter emergency fund",
      detail: `You have ${fmt(ef.liquid)} in cash — less than one month of essentials (${fmt(ef.essentialMonthly)}). A cushion keeps a surprise bill from landing on a credit card.`,
      action: `Set aside ${fmt(starterGap)} in an insured savings account${monthly > 0 ? `, about ${fmt(monthly)}/mo` : ""}.`,
      monthly,
    });
  }

  // 3. Employer match [R3]
  const r = p.retirement;
  if (r.employerMatchPct > 0 && r.contributionPct < r.employerMatchPct && p.income.grossAnnual > 0) {
    const missedPct = r.employerMatchPct - r.contributionPct;
    const missedAnnual = (p.income.grossAnnual * missedPct) / 100;
    const contribution = missedAnnual / 12;
    // A pre-tax contribution lowers take-home pay by less than its face value.
    // Use the user's own net/gross ratio (an average-rate proxy; the true cost
    // uses the marginal rate, so this slightly overstates the cost — conservative).
    // [R3] Judgment call: pre-tax deferral costs less take-home than gross; clamp 0.5–1.
    const takeHomeRatio = Math.min(1, Math.max(0.5, (p.income.monthlyNet * 12) / p.income.grossAnnual));
    const takeHomeCost = contribution * takeHomeRatio;
    const monthly = Math.min(free, takeHomeCost);
    free -= monthly;
    recs.push({
      id: "employer-match",
      priority: "high",
      title: `You may be leaving ${fmt(missedAnnual)}/yr of employer match unclaimed`,
      detail: `Based on what you entered, your employer matches contributions up to ${r.employerMatchPct}% of salary and you contribute ${r.contributionPct}%. Each matched dollar doubles your contribution before any investment return — check your plan's vesting schedule, since unvested match is lost if you leave.`,
      action: `Contributing ${r.employerMatchPct}% instead of ${r.contributionPct}% would capture the full match, costing about ${fmt(takeHomeCost)}/mo of take-home pay.`,
      monthly,
      needed: takeHomeCost > monthly + 0.5 ? takeHomeCost : undefined,
    });
  }

  // 4. High-interest debt [R4][R5]
  if (highInterest.length) {
    const total = sum(highInterest.map((d) => d.balance));
    const monthlyInterest = sum(highInterest.map((d) => (d.balance * d.apr) / 1200));
    // Size the plan with what's actually left after the steps above.
    const plan = planDebtPayoff(p.debts, free, "avalanche");
    // Judge "can never be paid off" against the whole surplus, not just what is
    // left this month: once earlier steps are funded, that money comes here.
    const capacity = plan.neverPaysOff ? planDebtPayoff(p.debts, Math.max(0, cf.surplus), "avalanche") : plan;
    const monthly = free;
    free = 0; // every remaining dollar goes here until the debt is gone
    recs.push({
      id: "high-interest-debt",
      priority: "high",
      title: `Pay down ${fmt(total)} of high-interest debt`,
      detail: `${highInterest.map((d) => `${d.name} (${d.apr}%)`).join(", ")} ${highInterest.length === 1 ? "costs" : "cost"} about ${fmt(monthlyInterest)} in interest every month. Each dollar paid down saves that rate for certain; investment returns carry no such certainty.`,
      action: capacity.neverPaysOff
        ? "Your payments don't cover the interest — contact the lender about hardship options or consolidation."
        : plan.neverPaysOff
          ? `Minimum payments alone don't cover the interest, so the balance is growing. Once the steps above are funded, send every spare dollar to ${highInterest[0].name}; at your full surplus it's gone in about ${capacity.months} months.`
          : `Use the avalanche method: minimums on everything, then every spare dollar to ${highInterest[0].name}. Debt-free in ${plan.months} months.`,
      monthly,
    });
  }

  // 5. Full emergency fund
  if (ef.essentialMonthly > 0 && ef.liquid >= ef.starterTarget && ef.gap > 0) {
    const monthly = Math.min(free, ef.gap / 12);
    free -= monthly;
    recs.push({
      id: "full-emergency",
      priority: "medium",
      title: `Grow your emergency fund to ${ef.targetMonths} months`,
      detail: `You have ${ef.monthsCovered.toFixed(1)} months of essentials saved. Given your ${p.about.incomeStability} income${p.about.dependents ? " and dependents" : ""}, aim for ${ef.targetMonths} months (${fmt(ef.target)}).`,
      action:
        monthly > 0
          ? `Add ${fmt(ef.gap)} — ${fmt(monthly)}/mo gets you there in about a year.`
          : `Add ${fmt(ef.gap)} once the steps above are funded.`,
      monthly,
      needed: monthly + 0.5 < ef.gap / 12 ? ef.gap / 12 : undefined,
    });
  }

  // 6. Retirement [R6]
  if (r.desiredAnnualSpend > 0) {
    const odds = `${pct(rp.sim.successProbability)} of simulated market histories`;
    if (rp.onTrack) {
      recs.push({
        id: "retirement",
        priority: "done",
        title: rp.yearsToRetirement <= 0 ? "Retirement spending looks sustainable" : "Retirement savings look on track",
        detail: `${rp.yearsToRetirement <= 0 ? "At your planned spending" : "At your current saving rate"}, your money lasts to age ${r.planToAge} in ${odds} (and in ${pct(rp.sim.historicalSuccess)} of actual US start years since ${rp.sim.source.firstYear}).`,
        action:
          rp.yearsToRetirement <= 0
            ? "Re-check this once a year, and whenever your spending changes."
            : "Keep contributing, and re-check this whenever your income, spending or goals change.",
      });
    } else {
      // A gap larger than take-home pay (or any gap once retired) can't be
      // closed by saving; say so instead of printing an impossible number.
      const reachable =
        rp.yearsToRetirement > 0 && Number.isFinite(rp.monthlyGap) && (cf.income <= 0 || rp.monthlyGap <= cf.income);
      const monthly = reachable ? Math.min(free, rp.monthlyGap) : 0;
      free -= monthly;
      recs.push({
        id: "retirement",
        priority: highInterest.length ? "medium" : "high",
        title: reachable
          ? `Retirement: about ${fmt(rp.monthlyGap)}/mo more to reach ${pct(TARGET_SUCCESS)} odds`
          : rp.yearsToRetirement <= 0
            ? "Your planned retirement spending looks hard to sustain"
            : "Retirement goal isn't reachable by saving alone",
        detail:
          rp.yearsToRetirement <= 0
            ? `At your planned spending, your money lasts to age ${r.planToAge} in ${odds} (${pct(rp.sim.historicalSuccess)} of actual US start years).`
            : `At your current pace, your money lasts to age ${r.planToAge} in ${odds} (${pct(rp.sim.historicalSuccess)} of actual US start years). You're saving ${pct(rp.savingsRate)} of gross pay including match; 15% is a common benchmark.`,
        action: highInterest.length
          ? "Once high-interest debt is gone, redirect those payments toward retirement saving."
          : reachable
            ? `Saving about ${fmt(rp.monthlyGap)}/mo more would raise the odds to ${pct(TARGET_SUCCESS)}. Retiring later or planning to spend less also raises them.`
            : rp.yearsToRetirement <= 0
              ? "Planning to spend less raises the odds. A fee-only planner can review your retirement income options."
              : Number.isFinite(rp.monthlyGap)
                ? `Closing it by saving alone would take about ${fmt(rp.monthlyGap)}/mo, more than your take-home pay. A later retirement age or lower planned spending are the levers that can.`
                : "Consider a later retirement age or lower planned spending; then revisit how much to save.",
        monthly,
        needed: reachable && rp.monthlyGap > monthly + 0.5 ? rp.monthlyGap : undefined,
      });
    }
  }

  // 7. Goals
  for (const g of goals) {
    if (g.progress >= 1) continue;
    const affordable = g.monthlyNeeded <= free + 0.5;
    const monthly = Math.min(free, g.monthlyNeeded);
    free -= monthly;
    recs.push({
      id: `goal-${g.goal.id}`,
      priority: affordable ? "low" : "medium",
      title: `${g.goal.name || "Savings goal"}: ${fmt(g.monthlyNeeded)}/mo keeps it on schedule`,
      detail: `${pct(g.progress)} funded, ${g.monthsLeft} months to go.`,
      action: affordable
        ? "Automate this transfer the day after payday."
        : "This doesn't fit after higher priorities — consider a later date or a smaller target.",
      monthly,
      needed: affordable ? undefined : g.monthlyNeeded,
    });
  }

  // Spending mix [R7]
  if (cf.income > 0 && cf.wantsShare > 0.3) {
    recs.push({
      id: "wants-share",
      priority: "low",
      title: `Wants are ${pct(cf.wantsShare)} of take-home pay`,
      detail: "The 50/30/20 guideline suggests about 30% for wants. Trimming here frees money for every goal above.",
      action: `Reducing wants to 30% frees ${fmt(cf.wants - cf.income * 0.3)}/mo.`,
    });
  }

  const order: Priority[] = ["critical", "high", "medium", "low", "done"];
  recs.sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority));

  const assets = sum(p.accounts.map((a) => a.balance));
  const liabilities = sum(p.debts.map((d) => d.balance));

  return {
    cashFlow: cf,
    emergency: ef,
    retirement: rp,
    debt,
    goals,
    recommendations: recs,
    score: healthScore(cf, ef, rp, highInterest, p),
    netWorth: assets - liabilities,
  };
}

/**
 * Composite 0–100 score from five equally weighted pillars. [R8] The pillars
 * follow the plan's priorities; equal weighting is a judgment call, not research.
 */
export function healthScore(
  cf: CashFlow,
  ef: EmergencyFund,
  rp: RetirementOutlook,
  highInterest: Debt[],
  p: Profile,
): number {
  if (cf.income <= 0) return 0;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const cashFlowScore = clamp(cf.surplusShare / 0.2); // 20%+ left over is full marks
  const emergencyScore = clamp(ef.target > 0 ? ef.liquid / ef.target : 1);
  const hiDebt = sum(highInterest.map((d) => d.balance));
  const debtScore = clamp(1 - hiDebt / Math.max(1, cf.income * 6));
  const retirementScore =
    p.retirement.desiredAnnualSpend > 0 ? clamp(rp.sim.successProbability / TARGET_SUCCESS) : clamp(rp.savingsRate / TARGET_RETIREMENT_SAVINGS_RATE);
  const matchScore =
    p.retirement.employerMatchPct > 0 ? clamp(p.retirement.contributionPct / p.retirement.employerMatchPct) : 1;
  return Math.round(((cashFlowScore + emergencyScore + debtScore + retirementScore + matchScore) / 5) * 100);
}

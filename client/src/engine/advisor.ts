import type { Debt, Goal, Profile } from "./types";

/**
 * WellStack's planning engine. Pure, deterministic functions that run entirely
 * on-device, so plaintext financial data never needs to leave the browser.
 *
 * The guidance follows a widely used "order of operations":
 *   1. Stop the bleeding (negative cash flow)
 *   2. Starter emergency fund (1 month of essentials)
 *   3. Capture the full employer match (an instant 100% return)
 *   4. Pay off high-interest debt (APR ≥ 8%)
 *   5. Full emergency fund (3–6 months)
 *   6. Retirement on track (target 15% of gross)
 *   7. Goals, then moderate-rate debt and taxable investing
 * It is educational guidance, not individualized regulated advice.
 */

export const HIGH_INTEREST_APR = 8;
export const SAFE_WITHDRAWAL_RATE = 0.04;
export const TARGET_RETIREMENT_SAVINGS_RATE = 0.15;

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

export interface RetirementProjection {
  yearsToRetirement: number;
  /** Real (inflation-adjusted) annual return used for projection. */
  realReturn: number;
  currentBalance: number;
  monthlyContribution: number;
  employerMonthly: number;
  projectedNestEgg: number;
  /** Nest egg needed to fund desired spending minus guaranteed income at a 4% withdrawal rate. */
  targetNestEgg: number;
  onTrack: boolean;
  /** Additional monthly saving needed to reach the target (0 if on track). */
  monthlyGap: number;
  /** Share of gross income being saved for retirement, including the match. */
  savingsRate: number;
  /** Year-by-year projected balance in today's dollars. */
  series: { age: number; balance: number; target: number }[];
}

/** Future value of a balance plus level monthly contributions. */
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

export function retirementProjection(p: Profile): RetirementProjection {
  const r = p.retirement;
  const years = Math.max(0, p.about.retirementAge - p.about.age);
  // Fisher equation: work in today's dollars so the target needs no inflating.
  const realReturn = (1 + r.expectedReturnPct / 100) / (1 + r.inflationPct / 100) - 1;
  const currentBalance = sum(p.accounts.filter((a) => a.type === "retirement").map((a) => a.balance));
  const gross = Math.max(0, p.income.grossAnnual);
  const employeeMonthly = (gross * (r.contributionPct / 100)) / 12;
  const employerMonthly = (gross * (Math.min(r.contributionPct, r.employerMatchPct) / 100)) / 12;
  const monthlyContribution = employeeMonthly + employerMonthly + Math.max(0, r.otherMonthly);
  const projectedNestEgg = futureValue(currentBalance, monthlyContribution, realReturn, years);
  const targetNestEgg = Math.max(0, r.desiredAnnualSpend - r.guaranteedIncome) / SAFE_WITHDRAWAL_RATE;
  const needed = requiredMonthly(currentBalance, targetNestEgg, realReturn, years);
  const series = [];
  for (let y = 0; y <= years; y++) {
    series.push({ age: p.about.age + y, balance: futureValue(currentBalance, monthlyContribution, realReturn, y), target: targetNestEgg });
  }
  return {
    yearsToRetirement: years,
    realReturn,
    currentBalance,
    monthlyContribution,
    employerMonthly,
    projectedNestEgg,
    targetNestEgg,
    onTrack: projectedNestEgg >= targetNestEgg,
    monthlyGap: Math.max(0, needed - monthlyContribution),
    savingsRate: gross > 0 ? (monthlyContribution * 12) / gross : 0,
    series,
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
  /** Monthly dollars this step should receive, if applicable. */
  monthly?: number;
}

export interface Advice {
  cashFlow: CashFlow;
  emergency: EmergencyFund;
  retirement: RetirementProjection;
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
  const rp = retirementProjection(p);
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

  // 2. Starter emergency fund
  const starterGap = Math.max(0, ef.starterTarget - ef.liquid);
  if (ef.essentialMonthly > 0 && starterGap > 0) {
    const monthly = Math.min(free, starterGap);
    free -= monthly;
    recs.push({
      id: "starter-emergency",
      priority: "high",
      title: "Build a starter emergency fund",
      detail: `You have ${fmt(ef.liquid)} in cash — less than one month of essentials (${fmt(ef.essentialMonthly)}). A cushion keeps a surprise bill from landing on a credit card.`,
      action: `Save ${fmt(starterGap)} in a high-yield savings account${monthly > 0 ? `, about ${fmt(monthly)}/mo` : ""}.`,
      monthly,
    });
  }

  // 3. Employer match
  const r = p.retirement;
  if (r.employerMatchPct > 0 && r.contributionPct < r.employerMatchPct && p.income.grossAnnual > 0) {
    const missedPct = r.employerMatchPct - r.contributionPct;
    const missedAnnual = (p.income.grossAnnual * missedPct) / 100;
    const monthly = missedAnnual / 12;
    free -= Math.min(free, monthly * 0.75); // pre-tax: roughly 75¢ of take-home per $1 contributed
    recs.push({
      id: "employer-match",
      priority: "high",
      title: `You're leaving ${fmt(missedAnnual)}/yr of employer match on the table`,
      detail: `Your employer matches up to ${r.employerMatchPct}% of salary but you contribute ${r.contributionPct}%. Matching dollars are an immediate 100% return.`,
      action: `Raise your workplace contribution from ${r.contributionPct}% to ${r.employerMatchPct}%.`,
      monthly,
    });
  }

  // 4. High-interest debt
  if (highInterest.length) {
    const total = sum(highInterest.map((d) => d.balance));
    const monthlyInterest = sum(highInterest.map((d) => (d.balance * d.apr) / 1200));
    // Size the plan with what's actually left after the steps above.
    const plan = planDebtPayoff(p.debts, free, "avalanche");
    const monthly = free;
    free = 0;
    recs.push({
      id: "high-interest-debt",
      priority: "high",
      title: `Pay down ${fmt(total)} of high-interest debt`,
      detail: `${highInterest.map((d) => `${d.name} (${d.apr}%)`).join(", ")} cost about ${fmt(monthlyInterest)} in interest every month. Paying it off is a guaranteed return no investment can promise.`,
      action: plan.neverPaysOff
        ? "Your payments don't cover the interest — contact the lender about hardship options or consolidation."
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
      action: `Add ${fmt(ef.gap)}${monthly > 0 ? ` — ${fmt(monthly)}/mo gets you there in about a year` : ""}.`,
      monthly,
    });
  }

  // 6. Retirement
  if (r.desiredAnnualSpend > 0 && rp.yearsToRetirement > 0) {
    if (rp.onTrack) {
      recs.push({
        id: "retirement",
        priority: "done",
        title: "Retirement is on track",
        detail: `Projected ${fmt(rp.projectedNestEgg)} by age ${p.about.retirementAge} (today's dollars) vs. a ${fmt(rp.targetNestEgg)} target.`,
        action: "Keep contributing and rebalance once a year.",
      });
    } else {
      recs.push({
        id: "retirement",
        priority: highInterest.length ? "medium" : "high",
        title: `Close a ${fmt(rp.monthlyGap)}/mo retirement gap`,
        detail: `At your current pace you'd have ${fmt(rp.projectedNestEgg)} at ${p.about.retirementAge} but need about ${fmt(rp.targetNestEgg)} to spend ${fmt(r.desiredAnnualSpend)}/yr with ${fmt(r.guaranteedIncome)} of guaranteed income (4% rule). You're saving ${pct(rp.savingsRate)} of gross; 15% is a common benchmark.`,
        action: highInterest.length
          ? "Once high-interest debt is gone, redirect those payments into retirement."
          : `Increase retirement saving by ${fmt(rp.monthlyGap)}/mo, or adjust retirement age or spending.`,
        monthly: rp.monthlyGap,
      });
    }
  }

  // 7. Goals
  for (const g of goals) {
    if (g.progress >= 1) continue;
    const affordable = g.monthlyNeeded <= free;
    recs.push({
      id: `goal-${g.goal.id}`,
      priority: affordable ? "low" : "medium",
      title: `${g.goal.name}: save ${fmt(g.monthlyNeeded)}/mo`,
      detail: `${pct(g.progress)} funded, ${g.monthsLeft} months to go.`,
      action: affordable
        ? "Automate this transfer the day after payday."
        : "This doesn't fit after higher priorities — consider a later date or a smaller target.",
      monthly: g.monthlyNeeded,
    });
    if (affordable) free -= g.monthlyNeeded;
  }

  // Spending mix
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

/** Composite 0–100 financial health score from five equally weighted pillars. */
export function healthScore(
  cf: CashFlow,
  ef: EmergencyFund,
  rp: RetirementProjection,
  highInterest: Debt[],
  p: Profile,
): number {
  if (cf.income <= 0) return 0;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const cashFlowScore = clamp(cf.surplusShare / 0.2); // 20%+ left over is full marks
  const emergencyScore = clamp(ef.target > 0 ? ef.liquid / ef.target : 1);
  const hiDebt = sum(highInterest.map((d) => d.balance));
  const debtScore = clamp(1 - hiDebt / Math.max(1, cf.income * 6));
  const retirementScore = rp.targetNestEgg > 0 ? clamp(rp.projectedNestEgg / rp.targetNestEgg) : clamp(rp.savingsRate / 0.15);
  const matchScore =
    p.retirement.employerMatchPct > 0 ? clamp(p.retirement.contributionPct / p.retirement.employerMatchPct) : 1;
  return Math.round(((cashFlowScore + emergencyScore + debtScore + retirementScore + matchScore) / 5) * 100);
}

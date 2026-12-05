import { HISTORICAL_RETURNS, RETURNS_SOURCE } from "./historicalReturns";

/**
 * Retirement outcome simulation on real (inflation-adjusted) US return history.
 *
 * Why: a single fixed return (the old projection) cannot show sequence-of-returns
 * risk, the way most retirement plans actually fail: the same average return
 * produces very different outcomes depending on when the bad years land
 * (Bengen 1994 found the 4% rule by testing each historical start year).
 *
 * Model (annual steps, everything in today's dollars):
 *   working years:  B ← B·(1+r) + C
 *   retired years:  B ← (B − W)·(1+r),  W = max(0, spending − guaranteed income)
 *   failure:        B < W at the start of any retired year before `planToAge`.
 *   r = s·stocks_real + (1−s)·bonds_real, rebalanced yearly to the user's own
 *   stock share s. WellStack does not recommend an allocation (docs/REGULATORY_MEMO.md).
 *
 * Two independent views:
 *   1. Historical: every start year 1928–2025, years taken in order and wrapping
 *      around to 1928 at the end (the wrap is a known simplification; paths that
 *      fit without wrapping are reported separately).
 *   2. Block bootstrap: 2,000 paths built from random 5-year blocks of history,
 *      keeping some of the year-to-year correlation that i.i.d. sampling destroys.
 *      Seeded, so results are deterministic and testable.
 */

export interface SimInput {
  age: number;
  retirementAge: number;
  planToAge: number;
  startBalance: number;
  /** Real dollars contributed per year while working. */
  annualContribution: number;
  /** Real dollars withdrawn per year in retirement. */
  annualWithdrawal: number;
  /** Share of the portfolio in stocks, 0–1. */
  stockShare: number;
}

export interface SimResult {
  /** Share of bootstrap paths where money lasts to planToAge. */
  successProbability: number;
  /** Share of historical start years (with wrap-around) that succeed. */
  historicalSuccess: number;
  /** Same, using only start years whose full path fits in the data without wrapping. */
  historicalNoWrap: { success: number; cohorts: number };
  /** Every historical start year; `fits` = path needs no wrap-around. */
  cohorts: { startYear: number; depletedAtAge: number | null; endBalance: number; fits: boolean }[];
  /** Worst historical start years by ending balance (or depletion age). */
  worstCohorts: { startYear: number; depletedAtAge: number | null; endBalance: number }[];
  /** Balance at retirement across bootstrap paths. */
  atRetirement: { p10: number; p50: number; p90: number };
  /** Percentile balance by age (bootstrap). */
  bands: { age: number; p10: number; p50: number; p90: number }[];
  paths: number;
  source: typeof RETURNS_SOURCE;
}

const REAL = HISTORICAL_RETURNS.map(([year, stocks, , bonds, inflation]) => ({
  year,
  stocks: (1 + stocks) / (1 + inflation) - 1,
  bonds: (1 + bonds) / (1 + inflation) - 1,
}));
const N = REAL.length;

/** mulberry32: tiny, fast, seedable PRNG. Not for cryptography. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Run one path of year indices; returns balances by year and depletion age. */
function runPath(inp: SimInput, yearIndex: (k: number) => number) {
  const years = Math.max(0, inp.planToAge - inp.age);
  const working = Math.max(0, inp.retirementAge - inp.age);
  const balances = new Float64Array(years + 1);
  let b = Math.max(0, inp.startBalance);
  balances[0] = b;
  let depletedAtAge: number | null = null;
  for (let k = 0; k < years; k++) {
    const y = REAL[yearIndex(k)];
    const r = inp.stockShare * y.stocks + (1 - inp.stockShare) * y.bonds;
    if (k < working) {
      b = b * (1 + r) + inp.annualContribution;
    } else if (depletedAtAge === null) {
      if (b < inp.annualWithdrawal) {
        depletedAtAge = inp.age + k;
        b = 0;
      } else {
        b = (b - inp.annualWithdrawal) * (1 + r);
      }
    }
    balances[k + 1] = b;
  }
  return { balances, depletedAtAge };
}

function percentile(sorted: Float64Array | number[], p: number) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[i];
}

/** Probability of success only — the cheap inner loop used when solving for a contribution. */
export function bootstrapSuccess(inp: SimInput, paths = 1000, seed = 42, block = 5) {
  const rand = rng(seed);
  const years = Math.max(0, inp.planToAge - inp.age);
  let ok = 0;
  for (let p = 0; p < paths; p++) {
    const idx = new Int32Array(years);
    for (let k = 0; k < years; k += block) {
      const start = Math.floor(rand() * N);
      for (let j = 0; j < block && k + j < years; j++) idx[k + j] = (start + j) % N;
    }
    if (runPath(inp, (k) => idx[k]).depletedAtAge === null) ok++;
  }
  return paths ? ok / paths : 0;
}

export function simulateRetirement(inp: SimInput, paths = 2000, seed = 42, block = 5): SimResult {
  const years = Math.max(0, inp.planToAge - inp.age);
  const working = Math.max(0, inp.retirementAge - inp.age);

  // 1. Historical cohorts.
  const cohorts = REAL.map((_, s) => {
    const { balances, depletedAtAge } = runPath(inp, (k) => (s + k) % N);
    return { startYear: REAL[s].year, depletedAtAge, endBalance: balances[years], fits: s + years <= N };
  });
  const fit = cohorts.filter((c) => c.fits);
  const worstCohorts = [...cohorts]
    .sort((a, b) => (a.depletedAtAge ?? Infinity) - (b.depletedAtAge ?? Infinity) || a.endBalance - b.endBalance)
    .slice(0, 5)
    .map(({ startYear, depletedAtAge, endBalance }) => ({ startYear, depletedAtAge, endBalance }));

  // 2. Block bootstrap.
  const rand = rng(seed);
  const byAge: Float64Array[] = Array.from({ length: years + 1 }, () => new Float64Array(paths));
  let ok = 0;
  for (let p = 0; p < paths; p++) {
    const idx = new Int32Array(years);
    for (let k = 0; k < years; k += block) {
      const start = Math.floor(rand() * N);
      for (let j = 0; j < block && k + j < years; j++) idx[k + j] = (start + j) % N;
    }
    const { balances, depletedAtAge } = runPath(inp, (k) => idx[k]);
    if (depletedAtAge === null) ok++;
    for (let k = 0; k <= years; k++) byAge[k][p] = balances[k];
  }
  const bands = byAge.map((col, k) => {
    const sorted = col.slice().sort();
    return { age: inp.age + k, p10: percentile(sorted, 0.1), p50: percentile(sorted, 0.5), p90: percentile(sorted, 0.9) };
  });
  const atRet = bands[Math.min(working, years)] ?? { p10: inp.startBalance, p50: inp.startBalance, p90: inp.startBalance };

  return {
    successProbability: paths ? ok / paths : 0,
    historicalSuccess: cohorts.filter((c) => c.depletedAtAge === null).length / N,
    historicalNoWrap: { success: fit.length ? fit.filter((c) => c.depletedAtAge === null).length / fit.length : NaN, cohorts: fit.length },
    cohorts,
    worstCohorts,
    atRetirement: { p10: atRet.p10, p50: atRet.p50, p90: atRet.p90 },
    bands,
    paths,
    source: RETURNS_SOURCE,
  };
}

/**
 * Smallest extra annual contribution that reaches `target` success probability,
 * by bisection. Uses common random numbers (fixed seed), so success is monotone
 * in the contribution and the bisection is well-defined.
 */
export function extraContributionForTarget(inp: SimInput, target: number, paths = 1000, toleranceAnnual = 60): number {
  if (inp.retirementAge <= inp.age) return 0;
  if (bootstrapSuccess(inp, paths) >= target) return 0;
  let lo = 0;
  let hi = Math.max(1000, inp.annualWithdrawal);
  const at = (extra: number) => bootstrapSuccess({ ...inp, annualContribution: inp.annualContribution + extra }, paths);
  for (let i = 0; i < 20 && at(hi) < target; i++) hi *= 2;
  if (at(hi) < target) return Infinity;
  for (let i = 0; i < 40 && hi - lo > toleranceAnnual; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}

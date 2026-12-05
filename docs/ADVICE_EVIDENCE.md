# Evidence behind every advice rule

Every threshold or rule the engine (`client/src/engine/advisor.ts`, `simulation.ts`) uses is
listed here. Each one has a primary source, or is marked **Judgment call**, or is marked
**Arithmetic** when it follows from the user's own numbers. Rule IDs (`[R#]`) appear in code
comments next to the constant.

"Not retrieved" means the work is cited from its bibliographic record and was **not** re-read
for this review. A reviewer should check the claim against the original.

## Summary

| ID | Rule (as implemented) | Basis | Status |
|---|---|---|---|
| R1 | Order of operations: cash flow → starter EF → match → high-interest debt → full EF → retirement → goals | Convention; each step's ordering argued below | **Judgment call** |
| R2 | Starter EF = 1 month of essentials. Full target = 3 months, +3 if income is variable, +1 with dependents, capped at 9 | No primary source found that sets these numbers | **Judgment call** |
| R3 | Capture the full employer match | Each matched dollar is a 100% immediate return before vesting | **Arithmetic** (+ vesting caveat) |
| R4 | "High-interest" = APR ≥ 8% | Compared with 1928–2025 US returns below | **Judgment call**, data-informed |
| R5 | Avalanche (highest APR first) is the default | Minimizes total interest; property-tested | **Arithmetic**. Snowball offered on behavioral grounds (Gal & McShane 2012) |
| R6 | Retirement: success probability from historical and bootstrap simulation. "On track" at ≥ 85%. 15% savings rate shown as a benchmark. 4% rule shown for reference only | Bengen 1994; Cooley, Hubbard & Walz 1998; our reproduction on Damodaran data | Method sourced; **85% is a judgment call**; 15% is **convention** |
| R7 | Flag wants > 30% of take-home | Warren & Tyagi, *All Your Worth* (2005), the "50/30/20" balanced-money formula | Sourced (not retrieved) |
| R8 | Health score = mean of five pillars, equally weighted | None | **Judgment call** |

## R1 — Order of operations

The order is a widely repeated convention, not a research finding. The arguments for each step:

- **Negative cash flow first.** Every later step needs a surplus. This is arithmetic.
- **Starter EF before the match.** A small cushion stops a surprise bill from going on a card at
  ~25% APR, which would undo the gain. **Judgment call.**
- **Match before high-interest debt.** The match is a 100% one-time return (R3), and no consumer
  APR is that high.
  - Caveats: unvested match is forfeited on leaving. The match is paid on contributions, which
    is not the same as take-home dollars (handled by the take-home ratio in R3).
  - **Arithmetic** under those caveats.
- **High-interest debt before the full EF and retirement.** The APR is certain. Expected market
  returns are not (R4).
- **The reviewer packet tests this order**: the CFP® cases record where a planner would deviate
  ([review/cfp-cases](review/cfp-cases)).

## R2 — Emergency-fund sizing

"3–6 months of expenses" is common in practitioner material, but no primary study was found
that sets a month count. The engine's rule:

- base 3 months
- +3 months for variable income
- +1 month with dependents
- cap 9 months
- counted against *essential* spending only

This is a **judgment call**. Labelled as such in code. The CFP® grading sheet asks about it.

## R3 — Employer match

- **Match value.** The missed match per year = `(match% − contribution%) × gross salary`, when
  the employer matches 100% up to `match%`. This is arithmetic on what the user entered.
- **Take-home cost.** 401(k) deferrals are pre-tax, so a $1 contribution costs less than $1 of
  take-home pay. The engine scales by the user's `net ÷ gross` ratio, clamped to 0.5–1.
  - This is an approximation (it ignores Roth deferrals, FICA and state tax), marked
    **Judgment call** in code.
- **Vesting.** The text tells the user to check the vesting schedule.
- **What is not modeled.** Match formulas other than 100% up to N% (for example 50% up to 6%).
  The input assumes the simple form. The CFP® packet tests whether this misleads (case notes).

## R4 — The 8% "high-interest" line

Damodaran, *Historical Returns on Stocks, Bonds and Bills* (`histretSP.xls`, sheet "Nominal vs
Real Data", 1928–2025, workbook dated 2026-01-01; SHA-256 recorded in
`client/src/engine/historicalReturns.ts`).

Computed by the code in this repository:

| Series, 1928–2025 | Geometric mean |
|---|---|
| S&P 500 incl. dividends, nominal | 10.02% |
| S&P 500, real (CPI-deflated) | 6.77% |
| 10-yr US T-bond, real | 1.45% |
| 3-month T-bill, real | 0.28% |

Rolling 10-year nominal stock returns came in **below 8% in 30 of 89 windows**. So paying down
an 8% debt beat a 100%-stock portfolio over a decade about one time in three. Below 8%, the
historical stock average wins more often, but with real variance.

8% is a **judgment call**:
- It sits between the real and nominal long-run stock return.
- It gets the obvious cases right: credit cards (~20–30%) are in, and typical mortgages and
  federal student loans (~4–7%) are out.

The CFP® cases include APR 7.9% and 8.0% twins (cases in `review/cfp-cases`) so a planner can
say whether the hard cutoff misleads.

## R5 — Avalanche vs snowball

- **Avalanche minimizes total interest.** This is a mathematical property (pay the highest-rate
  balance first) and is checked by a fast-check property over random debt sets
  (`properties.test.ts`: "avalanche never pays more total interest than snowball").
- **Payment math.** Checked to the cent against numpy-financial 1.1.0 `nper`/`fv` on 150 random
  loans (`finance.diff.test.ts`).
- **Snowball** (smallest balance first) costs more but may help people stick with it. Gal &
  McShane, "Can Small Victories Help Win the War? Evidence from Consumer Debt Management,"
  *Journal of Marketing Research* 49(4), 2012 (not retrieved). The Debt Planner shows both, with
  the interest difference. The text says to prefer snowball "only if quick wins will keep you
  motivated."

## R6 — Retirement

**Method.** Annual steps in real dollars, on Damodaran's real S&P 500 and 10-year T-bond series.
The portfolio is rebalanced yearly to the **user's own** stock share (the app does not recommend
one; see REGULATORY_MEMO). Two views are reported:

1. **Historical.** Every start year 1928–2025, in order, wrapping to 1928 at the end. The
   no-wrap subset is reported separately.
2. **Block bootstrap.** 2,000 paths of random 5-year blocks, seed 42. This keeps some
   year-to-year correlation.

The headline figure is the bootstrap probability. The solver finds the extra contribution that
reaches 85% (bisection with common random numbers, ±$60/yr).

**Sources:**
- Bengen, "Determining Withdrawal Rates Using Historical Data," *Journal of Financial Planning*,
  Oct 1994 (not retrieved). Bengen tested each historical start year and found 4% initial
  withdrawals, inflation-adjusted, lasted ≥ 30 years in every window tested.
- Cooley, Hubbard & Walz, "Retirement Savings: Choosing a Withdrawal Rate That Is Sustainable,"
  *AAII Journal*, Feb 1998 ("Trinity study"; not retrieved). Reported success *rates* rather
  than a single safe rate, which is the framing used here.

**Our reproduction** (`simulation.test.ts`, "agrees with Bengen…"). 30 years, $1M, withdrawal
inflation-adjusted:

| Stocks | Withdrawal | Historical (all) | Historical (no wrap, 69 cohorts) | Bootstrap | Worst start years |
|---|---|---|---|---|---|
| 50% | 4.0% | 94.9% | 92.8% | 93.1% | 1966, 1965, 1968 |
| 60% | 4.0% | 95.9% | 94.2% | 93.5% | 1966, 1965, 1968 |
| 75% | 4.0% | 95.9% | 94.2% | 93.2% | 1966, 1969, 1968 |
| 60% | 4.5% | 88.8% | 84.1% | 87.3% | 1966, 1968, 1969 |

**Finding.** On this data the 4% rule is slightly *tighter* than Bengen reported. It fails for
some mid-1960s retirees. Likely causes, not yet isolated:
- Damodaran's 10-year T-bond series vs Bengen's intermediate-term Treasuries. Long bonds did
  worse in the 1970s inflation.
- Withdrawal timing (we withdraw at the start of the year).
- Data revisions.

The app shows the 4% figure only as "a familiar reference point" and uses the simulation for
everything else.

**85% "on track"** is a **judgment call**. Planners commonly cite 70–90% Monte Carlo targets
(no primary source located). The CFP® sheet asks about it.

**15%** savings rate (including match) is shown only as "a common benchmark". It is a
**convention** with no primary source located. No rule or score depends on it unless the user
leaves retirement spending blank (then the retirement pillar falls back to it).

**What the model leaves out** (stated on screen):
- taxes and fees
- changes in spending over retirement
- Social Security claiming age
- non-US data
- the single-country survivorship of US equity history

## R7 — 50/30/20

Warren & Tyagi, *All Your Worth: The Ultimate Lifetime Money Plan* (Free Press, 2005; not
retrieved) proposes needs ≤ 50%, wants ≤ 30%, savings ≥ 20% of after-tax income.

The engine uses only the "wants > 30%" flag, as a low-priority note. The cash-flow pillar gives
full marks at a 20% surplus.

## R8 — Health score

Five pillars, each clamped to 0–1, averaged equally, × 100:
- cash flow: surplus ÷ take-home, full marks at 20% (R7)
- emergency fund: liquid ÷ target (R2)
- high-interest debt: 1 − balance ÷ 6 months of take-home
- retirement: success ÷ 85% (R6)
- match: contribution ÷ match

Equal weighting and the 6-month debt scale are **judgment calls**. The score is not validated
against any outcome. The persona set shows two consequences to watch:
- A case with an unaffordable near-term goal still scores 100 (goals aren't a pillar).
- A retiree scores high on "match" by default.

## How the math itself is checked

| Check | Count | File |
|---|---|---|
| `futureValue` vs `numpy_financial.fv`, to the cent | 150 random cases | `finance.diff.test.ts` |
| `requiredMonthly` vs `−numpy_financial.pmt` | 150 | same |
| Loan payoff months and interest vs `nper` + `fv` | 150 | same |
| Avalanche ≤ snowball interest; monotonicity; balance conservation | fast-check, 300–400 runs each | `properties.test.ts` |
| Allocated money ≤ surplus; score in 0–100 and monotone in income; negative cash flow first | fast-check, 60 runs each (each runs the simulation) | same |
| Simulation monotone in withdrawal and saving; deterministic; solver hits target | — | `simulation.test.ts` |
| Bengen agreement (pinned finding above) | — | same |
| Persona regressions (C03 debt wording, C12 impossible gap, C16 retiree) | 4 | `advisor.test.ts` |

The fixtures were generated by `scripts/gen-fixtures.py` from numpy-financial 1.1.0. Excel's
PMT/FV/NPER use the same sign convention and formulas. They were not run separately, because
no Excel was available here.

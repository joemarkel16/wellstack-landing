# Edge-case practice run

> **Not evidence.** Twenty more invented profiles, this time at the edges of Owed's target user
> and with bad input, run through the real engine by
> [`scripts/audit-edge-run.ts`](../../scripts/audit-edge-run.ts) on 2026-12-05. The point is to
> find wrong answers, empty screens and broken numbers before a real participant does, not to
> estimate totals. Companion to [AUDIT_DRY_RUN.md](AUDIT_DRY_RUN.md).

## Summary

- **No crashes, no NaN, no negative amounts** across all 20, including zero income and absurd input.
- **14 of 20 behaved as expected.** Controls found nothing or almost nothing, tax-credit rules
  excluded the people they should (a 19-year-old dependent, a 0% card), unknowns became
  questions rather than guesses, and job changes with nothing at stake raised no false alarm.
- **6 problems**, below, in order of how much they matter. **Problems 1–5 are fixed**
  (tests in `client/src/engine/edgeFixes.test.ts`); problem 6 waits for a tax reviewer.

## Problems found

| # | Profile | What happened | Why it matters | Suggested fix |
|---|---|---|---|---|
| 1 | E09 | Take-home typed as a yearly figure ($39,600 a month). No warning; the payoff step says "set up an automatic payment of $37,356 a month". | An absurd instruction on screen destroys trust in every other number. | Sanity check: if take-home × 12 is more than gross pay, ask "Is that per month or per year?" before showing money moves. |
| 2 | E03 | Two jobs entered as one $60k salary; the match is only at the $40k job. Owed shows $2,400; the real figure is $1,600. | Overstates the anchor move by 50% for anyone with a second job. | Ask "Is all of this pay from the job with the 401(k)?" and, if not, the pay at that job. |
| 3 | E08 | Contribution typed as 50% (meant 5%). Owed lowers estimated income by $30k and shows a $200 Saver's Credit this person can't get. | A typo creates money that isn't there. | Cap contributions at the IRS yearly limit when estimating income, and ask to confirm any rate above ~25%. |
| 4 | E07 | Between jobs, income $0. Owed suggests moving savings beyond one month of spending to a savings account. | Advice is mild, but with no income that cash is the runway; one month is too thin a buffer to suggest. | With zero or unknown income, hold the idle-cash move or keep a larger buffer. |
| 5 | E06 | Nothing to find. Home says "Every move we can see is done or set aside." | Wrong for someone who never had a move; a control participant would read it as an error. | A separate message when nothing was ever found: what Owed checked, and that it will look again when things change. |
| 6 | E13 | Low earner, three children, head of household: Owed counts a $300 Saver's Credit. Worked by hand, the refundable child tax credit here is capped by earned income, so the Saver's Credit only shifts money between credits and adds nothing. For E15 (one child, $52k household) it does add the full $272. | Likely overstates the Saver's Credit for low-income parents with several children. | Needs a tax reviewer before changing the engine; meanwhile add an assumption line that it may not add to a refund when child credits are large. |

## What the fixes do

1. **Take-home more than gross pay:** Owed asks "Is that what you take home in a year?" and
   shows no new moves until it's answered, with the question inside a "One number needs a
   check" card at the top of Home; other questions and the Zero Day projection wait too.
   "Yes, that's yearly" divides it by 12. Checked in the browser with the sample numbers.
2. **More than one job:** when the match is in play, Owed asks how much of the pay is from the
   job with the 401(k) ("All of it" is one tap) and sizes the match on that. Until then, the
   match's assumptions say it assumes all pay is from that job.
3. **Contribution above 25%:** Owed asks "Is that right?" before showing moves; once confirmed,
   contributions are capped at the 2026 limit ($24,500) when estimating income for tax credits.
4. **Cash buffer:** three months of spending stays in checking when no pay is coming in, two
   when pay varies, one otherwise; with no pay and no known spending, no idle-cash move.
5. **Nothing found:** Home says "Nothing to claim right now", lists what was checked and calls
   it a good sign. A separate message, "One number needs a check", covers fixes 1 and 3.

Side effect: the "how much is from this job" question now appears for every profile with a
missed match (6 of 18 in the first practice run, up from 2). It's one tap for most people.

Smaller notes: a $25 match move (E10) is at the edge of clutter; gig and self-employed
workers (E01, E02) get little beyond idle cash and the tax-pro signal, a scope decision rather
than a bug; a job change whose last day already passed with match unvested (E18) shows nothing,
where a short note that it was forfeited would be clearer.

## Results (after the fixes)

| Profile | Group | Sketch | Expect | Yearly | One-time | Moves | Questions | Pro |
|---|---|---|---|---|---|---|---|---|
| E01 | No employer plan | 26, gig and freelance work, $45k variable, no workplace plan, no IRA | Little or nothing; nothing about a match | $54 | $0 | F2 $54 | 0 | tax |
| E02 | No employer plan | 29, self-employed, $70k, $300/mo to an IRA, $15k in checking | Idle cash; Saver's Credit only if income qualifies | $454 | $0 | F2 $454 | 0 | tax |
| E03 | Two jobs | 25, two jobs: $40k with a 100%-to-4% match (contributing 0) plus $20k part-time with no plan; entered as one $60k salary | Match should be 4% of $40k = $1,600, not 4% of $60k | $2,429 | $0 | F1 $2,400, F2 $29 | 1 | none |
| E03b | Two jobs | E03 after answering the new question: $40k of the $60k is from the job with the 401(k) | Match $1,600 | $1,629 | $0 | F1 $1,600, F2 $29 | 0 | none |
| E04 | Other plan types | 27, teacher, $52k, 403(b) with no match, contributes 5% | No match move; maybe idle cash | $60 | $0 | F2 $60 | 0 | none |
| E05 | Irregular pay | 24, hourly with swinging hours, $38k average, small buffer, 1% into a 50%-to-6% match | Match, held only if short | $950 | $38 | F1 $950, F4 $38 | 1 | tax |
| E06 | Nothing to find | 28, $40k, no match offered, no debt, savings at 4.2%, credits not applicable | Nothing; a clear 'you're in good shape' rather than an empty screen | $0 | $0 | none | 0 | none |
| E07 | Bad input | 25, between jobs: income $0, $3k checking, card debt | No crash, no NaN; no match maths | $0 | $0 | none | 1 | none |
| E08 | Bad input | 26, $60k, contribution typed as 50% (meant 5%), 100%-to-5% match | Nothing found; ideally a sanity question | $0 | $0 | none | 1 | none |
| E09 | Bad input | 27, $55k, take-home typed as yearly ($39,600 a month) | Ideally flagged; at least no absurd payoff plan | $0 | $0 | none | 1 | none |
| E10 | Small amounts | 26, $50k, contributes 5.9% to a 50%-to-6% match | A $25 move at most; is it clutter? | $25 | $0 | F1 $25 | 1 | none |
| E11 | Debt | 25, $56k, $6k on a 0% promotional card, match taken | No high-interest move | $27 | $0 | F2 $27 | 0 | none |
| E12 | Debt | 27, $48k, short each month, no match, $14k across two cards | Debt pro signal (free help); nothing that lowers take-home | $0 | $0 | none | 0 | debt |
| E13 | Tax credits | 30, $30k, head of household, three children, didn't claim the EITC | Large EITC; Saver's Credit capped by low tax | $300 | $7,370 | F12 $7,070, F1 $300, F4 $300 | 1 | will |
| E14 | Tax credits | 19, first job, $28k, still claimed as a dependent, saving 3% | No Saver's Credit (dependent), no EITC (under 25, no children) | $28 | $0 | F2 $28 | 0 | none |
| E15 | Tax credits | 26, married filing jointly, one child, household $52k, didn't claim the EITC, saving 4% | EITC for a couple; Saver's Credit at joint limits | $0 | $1,368 | F12 $1,096, F4 $272 | 0 | will |
| E16 | Job change | 27, leaving; match already vested, no FSA; new job has no match | No F15 money; checklist still useful | $48 | $0 | F2 $48 | 0 | none |
| E17 | Job change | 28, leaving after the match vests (vest date before last day) | No unvested-match warning | $38 | $0 | F2 $38 | 0 | none |
| E18 | Job change | 25, leaving with a last day already past and $1,800 unvested | Shouldn't tell them to move the date | $0 | $0 | none | 0 | none |
| E19 | Unknowns | 26, $64k, $20k cash with interest rate unknown, HSA eligible with deposit unknown, loans with match unknown | Questions, not guesses | $1,356 | $0 | F1 $1,280, F2 $76 | 4 | none |
| E20 | Unknowns | 28, $72k, student-loan match 'yes' but loans paid off, contributing 2% of a 100%-to-5% match | Plain F1; no loan route | $2,195 | $0 | F1 $2,160, F2 $35 | 1 | none |

# Concierge Money Found audit (Phase 0)

Do with 20 people, one at a time, what the product would do for them. (Updated December 2026: Owed now runs each session; the plan was first written for a by-hand audit.) This tests the riskiest assumption:
**is there enough money on the table to justify the fee?**

## Setup

- Participants: 20 from the interviews (ages 22–28, first job).
- **Charge $29** (decided). Payment shows real willingness; free audits measure politeness.
  Refund anyone who asks. The interview script and recruiting messages say the same.
- 45-minute session (screen share; they look things up, you don't log into their accounts).
  Follow up at 30 days.
- **Privacy:** don't collect account numbers, credentials or statements. Record only the
  figures needed below, under a participant ID. Keep the ID-to-name key separate and delete it
  when the study ends.
- **Guardrails apply** (GUARDRAILS.md): name no funds, banks, cards or insurers. Explain each
  opportunity as general information. Use "you could", not "you should".

## Before the sessions

- **Recruit** with [AUDIT_RECRUITING.md](AUDIT_RECRUITING.md): screener, outreach messages
  and the mix to aim for.
- **Practise** on the invented profiles in
  [AUDIT_DRY_RUN.md](../review/AUDIT_DRY_RUN.md) (not evidence; it shows what the engine finds
  and where it asks questions).
- **One Owed vault per participant**, on the facilitator's device, username = participant ID
  (P01…). Nothing is linked: you type what they read out. Delete the vaults when the study ends.

## Session checklist (Owed runs it)

You type the participant's numbers into Owed while they look things up. Owed does the math the
same way every time, and the session also tests the app on real people. Record in the tracker
what Owed shows for each move; if you disagree with Owed, record both and say why in
`assumption_notes`. That disagreement is a finding.

1. **The four questions** (Owed's onboarding): pay, spending, accounts, debts.
2. **F1 Match:** benefits portal. Contribution %, exact match formula (tiers), salary.
3. **F11 Student-loan match:** does the plan match student loan payments? Ask HR or look in
   the plan's summary if they don't know.
4. **F2 Idle cash:** balances and the rate each account pays. Owed compares with its dated
   T-bill benchmark and ignores gaps under $25 a year.
5. **F3 Debt:** balances, APRs, minimums.
6. **F5 HSA:** plan type, whether the employer deposits into an HSA, whether they've opened one.
7. **Tax moves (F4, F12, F13):** filing status, children, whether last year's return claimed
   the EITC, tuition paid this year. Owed asks these last; note if the participant balks.
8. **F6 and F14, subscriptions and fees:** go through last month's statement together and type
   in recurring charges. Fees: count from the statement; Owed's F14 needs linked transactions,
   so record fees by hand with the amount and kind.
9. **F7 Forgotten money:** search the official state site together (and the DOL Lost and Found
   for old plans). Record any amount shown.
10. **F15 Job change:** only if they're leaving or just left a job. Unvested match and vesting
    date, FSA balance, old plan balance.
11. **F8 Earning power:** occupation and metro, compared with the BLS median. Shown only, never
    counted.
12. **When to get a pro:** note any signal Owed shows and whether the participant agrees it fits.

End with their top three actions, in their own words. Ask which they'll do this week, and
mark those in Owed (nothing else) so the follow-up can compare.

## 30-day follow-up (message + 10-minute call)

- Which actions did they take? Record **captured $/yr** for each, confirmed by the participant.
- "Would you pay $79/yr for this to keep happening?" yes / no / price named.
- What was confusing or felt like a sales pitch?

## Results

Use [concierge-audit-tracker.csv](concierge-audit-tracker.csv), one row per participant per
opportunity. Put yearly values in `identified_usd_per_yr` and one-time values (F4, F7, F12,
F13, F15) in `one_time_usd`, never both; this keeps the two totals apart, as in the app.

Score it with `npx tsx scripts/audit-score.ts docs/strategy/concierge-audit-tracker.csv`. It
computes the measures below and the share by move; F8 rows are never counted.

| Measure | Go bar |
|---|---|
| Median **identified** $/yr per participant | ≥ $300 (aim for ≥ 4× the fee) |
| Share capturing at least one item within 30 days | ≥ 50% |
| Median **captured** $/yr | report it; this sets the honest marketing number |
| Would pay $79/yr (yes) | ≥ 30% of participants |
| Which opportunity carries the total | decides the order of PRODUCT_SPEC Phase 1 |

If the median is under $300: stop and reconsider the target user (D2) or the whole proposition
before writing code.

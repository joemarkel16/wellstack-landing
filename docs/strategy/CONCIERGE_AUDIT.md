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

- **Get counsel's answer to P1 first** ([COUNSEL_BRIEF.md](../review/COUNSEL_BRIEF.md)): whether
  a paid session with one person counts as advice for compensation, and what the consent text
  should say. Recruiting can start meanwhile; don't take payment until it's answered.
- **Run the employer interviews alongside** ([EMPLOYER_INTERVIEWS.md](EMPLOYER_INTERVIEWS.md)):
  five conversations with people who run benefits.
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
   **Time it:** start a timer when they start looking for the plan facts (match, vesting,
   student-loan match, HSA deposit) and stop it when you have them. Record the plan, not the
   person, on a new row of [employer-plan-facts.csv](employer-plan-facts.csv); see below.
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

**For every move that applies, mark `found_again_next_year`.** Y if this money would show
up again next year even after they act now, with no new life event, and they probably wouldn't
catch it alone. Typical answers, but judge each case:

| Usually Y | Usually N |
|---|---|
| Tax credits they stay eligible for (F4, F12, F13): claimed every year | The match once fixed (F1), unless a raise or new plan resets it |
| New subscriptions, price rises and fees (F6, F14) | An HSA once opened (F5), forgotten money once claimed (F7) |
| Idle cash, if rates move and balances grow (F2) | Job-change money (F15): it needs a new life event |

This is the year-two question: whether there's enough left to justify renewing.

**Throughout: write down every question the participant asks**, in their words, in
`questions_asked`. Put it on the row of the move it's about; anything else goes on the
participant's `Q` row. Separate questions with `;` and start each with a tag:

| Tag | The participant is asking… | Example |
|---|---|---|
| `where:` | where to find a number Owed needs | "where: where does it say my match formula?" |
| `what:` | what to do about something Owed has no move for | "what: should I pay off my car or invest?" |
| `move:` | about one of Owed's moves: how, why, is it safe | "move: why only up to 6%?" |
| `other:` | anything else | "other: who can see this?" |

Write the question down even if you answered it. Don't prompt for questions: the point is
what people ask unprompted.

End with their top three actions, in their own words. Ask which they'll do this week, and
mark those in Owed (nothing else) so the follow-up can compare.

**Last, after the top three (so it can't steer them): which idea would they use first?**
Show the five cards below, one line each, in a different order for each participant. Ask
"Which of these would you open first, and why?" Record the key in `first_feature` on the
participant's `Q` row, and the why in `comments`. `none` is a valid answer: record it.

| Key | Card, as read aloud |
|---|---|
| `decoder` | Photograph your offer letter, pay stub or benefits guide; Owed reads it and fills in the numbers. |
| `compare` | Compare two job offers on total pay: salary, match, HSA, vesting, bonus. |
| `doit` | Do it with me: the exact HR email, form field or phone script for each move. |
| `assistant` | Ask questions about your own numbers and moves, and get answers that use them. |
| `recap` | A short story-style recap of what you found and kept this year, to keep or share. |

This decides what to build after the core: it is not a vote on whether Owed is worth paying for.

## 30-day follow-up (message + 10-minute call)

- Which actions did they take? Record **captured $/yr** for each, confirmed by the participant.
- "If Owed checked again in a year, what would you expect it to find?" Note the answer in
  `comments`; correct `found_again_next_year` if they know something you didn't (a planned
  raise, a move).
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
| Questions by tag | decides whether any AI feature is built, and which (below) |
| Would use first (`first_feature`) | decides what to build after the core; read it with the questions by tag |

**Next year's money decides the subscription.** The scorer reports the median, per
participant, of money on rows marked `found_again_next_year` = Y. Compare it with the $79
renewal: if it's well under that, people will cancel after year one even when year one goes
well. Then the options are a one-time price for the audit, or the employer channel, where every
new hire starts the cycle again.

## Employer plan facts (the employer-database test)

[employer-plan-facts.csv](employer-plan-facts.csv) records facts about **plans, not people**:
one row per participant's employer plan, with **no participant ID**, so the sheet can't be
joined back to anyone. If a participant's employer is so small that naming it identifies them,
write the industry and size band and leave `employer` as "small employer".

Record the match formula exactly as the plan states it, vesting, auto-enrolment default,
student-loan match, the employer's HSA deposit, where it was found (benefits portal, summary
plan description, HR), the minutes it took, and whether they found it without asking HR.

Summarise with `npx tsx scripts/plan-facts.ts docs/strategy/employer-plan-facts.csv`. It
reports employers seen more than once, median minutes to find and how many distinct formulas
there are. It tests the moat idea: if the facts take long to find and employers repeat, a
shared database (opt-in, plan facts only) saves the next person real effort. With 20
participants, repeats will be rare; the minutes matter more.

**Questions decide the AI question.** The scorer counts questions and participants per tag and
lists every `what:` question verbatim.

- Mostly `where:`: people get stuck finding their own numbers. The case is for a document
  reader that fills in fields from a benefits summary or pay stub, each confirmed by the person,
  with Owed's rules still deciding what's owed.
- Mostly `what:`: people want help beyond Owed's moves. The `what:` list is the real scope of
  any chat feature. Take it to counsel before building, because open-ended answers move toward
  personalised advice, and it has to fit the encryption promise.
- Mostly `move:`: the explanations aren't doing their job. Fix the copy first.
- Few questions at all: build neither.

If the median is under $300: stop and reconsider the target user (D2) or the whole proposition
before writing code.

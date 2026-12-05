# Brief for counsel

A short paid consultation, a few hours, with a lawyer who knows investment-adviser law and
consumer fintech. This page is what to send first. The full question list is
[COUNSEL_QUESTIONS.md](COUNSEL_QUESTIONS.md); this brief puts five of them first.

## Owed in one paragraph (facts as of December 2026)

Owed is an app for people in their first five years of full-time work. It finds money they are
already owed in their own numbers: employer 401(k) match they aren't getting, an employer HSA
deposit they haven't opened an account for, tax credits (EITC, education credits, Saver's
Credit), idle cash, high-interest debt, subscriptions and bank fees, unclaimed property, and
money at risk in a job change (unvested match, an FSA balance). Each finding states a dollar
amount, the steps, the rule behind it and its official source. Users type their numbers in or
link accounts through a data provider (a test provider only today). Everything is computed on
the user's device and stored encrypted end to end: the company cannot read any user's finances.
Owed names no fund, bank, card or insurer, takes no referral fees, places no trades and holds
no money. It is pre-launch with no users.

## What changed since the regulatory memo

[REGULATORY_MEMO.md](../REGULATORY_MEMO.md) §2 was written for an earlier version
("WellStack"). Read it with these corrections:

| Memo says | Now |
|---|---|
| Free, no business model | Planned **$79 a year** subscription (not yet charged). A **$29** paid concierge session is about to start (P1 below). |
| No account links | Optional account linking through a data provider; balances and transactions are encrypted to the user's device before the server stores them. |
| Outputs: steps, scores, simulations | Also the money-found moves above, a money calendar, a job-change checklist, and a "when to get a pro" screen that points to kinds of free or paid help, never to a firm. |
| Names no security or fund | Still true for anything users can see. A demo-only investing screen names ETFs (P4). |

## The five questions, in order

**P1. The paid concierge sessions (new; see C13). Needed before the first session.**
We plan to run 20 paid sessions: $29, refundable on request, 45 minutes on video. The founder
types the participant's numbers into Owed while they read them out, Owed shows what it finds,
and the participant chooses up to three actions. The founder explains rules generally, names
no products, and says "you could", not "you should". 30-day follow-up.
- Is this investment advice for compensation, given a person is walking through one individual's
  finances for a fee? Does the answer change if the session is free, or if the founder only
  operates the app and doesn't comment?
- Any state-law issue (financial planner titles, credit counseling) for the debt and tax parts?
- What should the consent and disclaimer text say?

**P2. Is the subscription app an investment adviser? (C1–C3, with today's facts)**
With a $79 subscription and the outputs above, is Owed "advising others … as to the
advisability of investing in … securities" for compensation? Which outputs carry the risk: the
match contribution rate, the retirement simulation, the old-401(k) options at a job change? Is
the publisher exclusion out of reach because every output is personalised?

**P3. Sharing employer plan facts (new; see C12).**
We'd like users to opt in to sharing facts about their **employer's plan**, not themselves:
"Acme matches 100% up to 5%, vests over 3 years". This would be separate from the encrypted
personal data and never linked to a user. Is that personal information under state privacy laws
or the FTC Safeguards Rule? What has to be true of the design so that it isn't, and so the
"we can't read your finances" claim stays accurate?

**P4. The investing preview (C11).** Demo only, behind a switch. Shows what the user's own
funds cost a year, the target-date year matching their retirement age, and ten widely held ETFs
with categories ordered by age band. Which parts could ship without registration, and which
can't?

**P5. Selling Owed to employers (new; see C14).** Instead of, or as well as, the $79
subscription, an employer would pay for its employees to use Owed, from its own funds. The
employer sees totals only, never an individual. Does that make Owed, or the arrangement, an
ERISA plan or a plan fiduciary (especially for the contribution-rate suggestion and old-401(k)
options at a job change)? What structure keeps it simple? Not needed before the consumer
launch; needed before the first employer pilot.

## What we need back

For each of P1–P5: can we do it as described; if not, what would change the answer
(wording, removing an output, a different structure); and anything we must not do. A short
written answer is enough. If P2's answer is "you'd need to register", the cost and timeline of
registering, compared with redesigning the outputs.

## What to send with this

- This brief and [COUNSEL_QUESTIONS.md](COUNSEL_QUESTIONS.md)
- [REGULATORY_MEMO.md](../REGULATORY_MEMO.md) with [copy-inventory.csv](copy-inventory.csv)
  (every phrase the app shows, classified)
- [CONCIERGE_AUDIT.md](../strategy/CONCIERGE_AUDIT.md) and the recruiting messages in
  [AUDIT_RECRUITING.md](../strategy/AUDIT_RECRUITING.md) (for P1)
- [GUARDRAILS.md](../strategy/GUARDRAILS.md) (the wording rules the app and sessions follow)
- A screen recording of the app with sample numbers, including the investing preview

Don't send real participant data; there isn't any yet, and the audit never collects account
numbers or statements.

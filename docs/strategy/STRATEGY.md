# WellStack strategy (draft for founder review)

Status: **draft v0.1, all consultant recommendations accepted provisionally, pending founder review.**
Every decision below is marked so it can be reversed in one place.

## The bet in one sentence

Young professionals in their first jobs leave real money unclaimed: the employer match, idle
cash, high-rate debt, benefits they never set up. WellStack finds it, shows the dollar value,
helps them act, and is paid only by them. It should return more than its yearly fee, and it
proves that with a receipt.

## Decisions taken (review these)

| # | Decision | Chosen | Main alternative | What would make us reverse it |
|---|---|---|---|---|
| D1 | Privacy vs. convenience | **Hybrid.** Optional account linking, with linked data stored only under the user's key. Everything else end-to-end encrypted, as today | Stay manual-only and zero-knowledge | Concierge users won't link accounts, or won't keep up with manual entry |
| D2 | First customer | **People in their first job, roughly 22–28**: salaried, a new 401(k), student loans, cash sitting in checking | Students; or 28–35 with higher incomes and partners | Median money found for this group is below about $300 in the concierge test |
| D3 | Revenue | **Subscription only.** No affiliate, referral or lead-gen revenue, ever, written into the brand | Free tier funded by referrals (Credit Karma / NerdWallet model) | Willingness to pay is under 2% at every price tested |
| D4 | Channel | **Direct-to-consumer first, plus one employer pilot** run alongside it | Employer-only (B2B2C) | Employer pilot converts far better per dollar spent |
| D5 | Human advice | **None at launch.** Software only, no CFP® calls | Paid tier with CFP® access (Origin-style) | Users won't act without a human, or counsel recommends partnering with a registered adviser anyway |
| D6 | The word "leverage" | **Banned** in product and marketing. The promise is "find the money you're leaving on the table" | — | — |

## Positioning

- **For:** people a few years into their first salaried job who suspect they're "doing money
  wrong" but don't know what to fix first.
- **Promise:** "WellStack finds the money you're leaving on the table, then shows you exactly
  what to do with it. Paid only by you, never by banks."
- **Proof:** a running **Money Found** total, and a year-end receipt.
- **Trust:**
  - Financial data is encrypted under the user's key.
  - The threat model is published.
  - The app makes no product recommendations and earns no commissions.
- **Not:** a budgeting app, a trading app, a credit-score app, or a net-worth dashboard.
  Net worth is shown, but it isn't the headline.

## Why someone pays every year

1. **It pays for itself, and shows it.** Median Money Found should be well above the fee.
   Test bar: ≥ 4× the fee.
2. **Life events bring people back.** New job, raise, move, tax season, a partner, a car, a
   bonus. Each triggers a fresh audit.
3. **No conflicts.** "We don't get paid when you open a card" is a reason to pay, and
   competitors funded by referrals can't copy it.

## Why the gap exists: advice for young professionals (research, December 2026)

The claim to test was "people need financial advisors less". The research points the other
way: the need is there, but advisors aren't built for young people, who fill the gap with
generic help.

**Status of these figures:** every number below comes from search summaries of the reports.
The Gallup and Cerulli pages couldn't be opened from the build session, and none of the
primary reports has been read. Check each one in a browser before it goes into a pitch or
onto the site.

| Finding | Figure | Source | Checked |
|---|---|---|---|
| Advisors retiring | ~109,000 (37.5% of the industry) plan to retire within 10 years | Cerulli, Jan 2024, via InvestmentNews | No |
| Projected shortage | 90,000–110,000 advisors by 2034 | McKinsey, using Cerulli data | No |
| Counterpoint | The shortage story rests on an outdated headcount model | Wealth Management, 2026 | No |
| Who advisors serve | 71% of households have under $100k to invest; 8% of advisors target them | Cerulli, 2016 (old, still the most cited) | No |
| Wanting paid advice | 68% of affluent investors vs 33% of those under $100k in assets | Cerulli, 2025, via Yahoo Finance | No |
| Where young people go | Of those who sought guidance, 14% of Gen Z and 21% of millennials used a professional (55% of boomers) | Gallup, 2026 | No |
| AI and social media | ~1 in 4 Gen Z and millennials have used AI for financial guidance; 42% of under-30s get advice from social media | Gallup, 2026, via Fortune | No |
| Main news source | 60% of Gen Z investors: social media; 21%: an advisor | Betterment, 2026, via InvestmentNews | No |

**What it means for Owed** (if the figures hold):

- **The gap is structural.** Young professionals are outside advisors' business model, not
  outside the need.
- **The competition is generic help.** Social media and chatbots answer in general; they
  can't work from your own pay stub, match formula or statements, and they don't check
  whether you fixed it. Owed's edge is a figure from your own numbers, plus follow-through.
- **Positioning:** not "a cheaper advisor", but the help advisors don't offer at your stage.
  It sits in between: for people who want to understand their money, and it says plainly
  when a professional is worth it.
- **What the product does about it** (built): "Why this works" on every move, visible
  sources, the job-change flow, and a "when to get a pro" signal.
- **For the audit to test:** whether young professionals want this help enough to act on it,
  and whether leading with a found dollar figure beats leading with "advice".

## Pricing (to test, not decided)

- **Annual: $79** (test $49 / $79 / $99). Monthly at $9.99 exists only as an anchor that
  makes the annual plan look better.
- **"Pays for itself" guarantee.** If confirmed *captured* savings in year 1 are less than the
  fee, the user gets a refund. Terms need counsel review: GUARDRAILS G-11, G-12.
- Free tier: one complete Money Found audit, plus seeing the total. Acting on the full ranked
  plan, tracking captures and getting nudges need a subscription.
- Couples plan: later (spec §8).

## Competitive frame (check current prices before using externally)

| Player | Model | Our difference |
|---|---|---|
| Monarch, Copilot | Paid tracking and budgeting (~$95–100/yr) | We sell outcomes (money found), not dashboards |
| YNAB | Paid budgeting method (~$109/yr) | No budgeting discipline needed |
| Rocket Money | Subscription cancellation and bill negotiation, paid tier and fee share | Broader: benefits, cash, debt, tax, earning power. No fee share |
| Credit Karma, NerdWallet | Free, paid by referrals | No conflicts |
| Empower | Free tracking, sells wealth management | Doesn't sell investments |
| Origin | Subscription plus access to human planners | Cheaper, software only, encrypted |

## Metrics and go/no-go gates

| Stage | Metric | Go bar |
|---|---|---|
| Interviews (n = 15–20) | Can name a money problem from the last 30 days, and has paid for some money tool | ≥ 60% |
| Concierge audit (n = 20) | Median Money Found ($/yr, counted conservatively) | ≥ $300; aim for ≥ 4× the fee |
| Concierge audit | Captured within 30 days (user confirms at least one action) | ≥ 50% of participants |
| Landing page | Pre-order rate at the chosen price | ≥ 3% of visitors who see pricing |
| Beta | Activation: first Money Found item in ≤ 5 minutes | ≥ 70% |
| Beta | Still active after 30 days | ≥ 40% |
| Year 1 | Annual renewal | ≥ 60% |

These bars are judgment calls, set *before* the data comes in so we can't move them afterwards.

## Biggest risks, in order

1. **Not enough money found** for the target user to justify the fee. The concierge test
   checks this first.
2. **Young users won't pay for software they consider a commodity.** The pricing test and the
   employer pilot hedge this.
3. **Regulatory drift.** Features that recommend specific products push us toward
   investment-adviser, insurance-producer or credit-repair rules. See GUARDRAILS.md.
4. **Account linking erodes the privacy story.** We need honest copy and the sealed-sync
   design (spec §5).
5. **Getting customers is expensive.** Fintech ads cost a lot. The plan depends on organic
   channels: the year-end receipt is shareable, plus creators and employers.

## Documents

- [PRODUCT_SPEC.md](PRODUCT_SPEC.md): what to build, what to keep from today's WellStack, and what to cut.
- [GUARDRAILS.md](GUARDRAILS.md): the regulatory and harm register.
- [NAMING.md](NAMING.md): "WellStack" is a working title; the shortlist and how to test it.
- [INTERVIEW_SCRIPT.md](INTERVIEW_SCRIPT.md): customer interviews.
- [CONCIERGE_AUDIT.md](CONCIERGE_AUDIT.md) and [concierge-audit-tracker.csv](concierge-audit-tracker.csv): a manual Money Found audit for 20 people.
- [AUDIT_RECRUITING.md](AUDIT_RECRUITING.md): screener, outreach messages and the mix of participants to aim for.
- [AUDIT_DRY_RUN.md](../review/AUDIT_DRY_RUN.md): a practice run on invented profiles. **Not evidence.**

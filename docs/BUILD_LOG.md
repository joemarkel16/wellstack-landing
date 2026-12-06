# Build log: Owed, December 5 2026

What was built while you were out, what was checked, and what is still open. Branch:
`claude/encrypted-financial-advisory-app-oyugxv`.

## Read this first: the build is ahead of the validation gate

PRODUCT_SPEC says nothing gets built until the concierge audit clears its bar (median
≥ $300 found, ≥ 50% captured). You asked me to build, so I did, but the audit hasn't run yet.

Everything below is a working prototype on real code. It doesn't show that people will pay or
come back. Run the audit (docs/strategy/CONCIERGE_AUDIT.md) before spending on design polish,
a real data provider, or marketing.

## Commits today

| Commit | What |
|---|---|
| `fb783bd` | Money Found engine (F1–F6), Zero Day projection, new profile fields, Maya sample profile |
| `8d910a1` | Read-only account linking: sandbox provider, encrypted tokens, sync sealed to the device key |
| `79ace20` | The Owed app itself: mobile-first screens on the real engine, e2e extended to linking |
| `6fe77e9` | Welcome screen, dark sign-in, contrast fixes, old shell removed |
| `b665c9b` | Weekly streak, derived only from the Money Found log |

## What a user can do now

1. **Welcome.** "Get what you're owed." From here they create an encrypted vault; the Secret
   Key and Emergency Kit are unchanged.
2. **Four questions.** Pay, employer match, HSA, then accounts (connect, type in, or later).
   "Explore with sample numbers" loads Maya, a 25-year-old in her first job.
3. **Found (home).**
   - The year's Money Found total, split into "in your pocket" and "waiting".
   - This week's move.
   - Last month's recap.
   - Zero Day.
   - A weekly streak: weeks in which you marked a move done or set one aside on purpose.
   - Questions that would unlock more moves.
   - The waiting and captured lists.
4. **Move.** Steps, every assumption behind the number, and "I did this" or "Not for me". The
   employer-match move has a contribution slider that shows the match and the take-home change.
5. **Worth.**
   - Net worth with a 12-month trend.
   - Zero Day at the user's own median pace, plus how much sooner it comes if the open moves are
     done.
   - Cash, investments (stock / bond / cash split, fund fees, uninvested cash, shown as
     information only) and debts.
6. **All accounts.** Connect sandbox institutions, refresh, disconnect. An account you typed in
   by hand is adopted when you connect it, not counted twice.
7. **Recap** for each finished month, and the **year receipt**, which you can print or save as
   a PDF.
8. **You.** The old profile editor, debt planner, retirement planner and Security Center are
   all still reachable here. Also: accent colour and lock.

## How linking keeps the promise

The server fetches balances and seals each fetch to a P-256 key that only the user's devices
hold. Each fetch uses a fresh ephemeral key, and the AAD binds it to the user, the link and the
message. The device opens it, merges it into the encrypted vault, and deletes the sealed copy.

Provider tokens are encrypted at rest. The server won't start in production without
`LINK_TOKEN_KEY`. The server can still see balances in memory during a fetch, and it knows which
institutions a user linked. THREAT_MODEL T8 spells this out, and so does the Accounts screen.
Full protocol: PROTOCOL §12.

## Verified

| Check | Result |
|---|---|
| Unit and property tests | 197 client + 24 server, passing |
| Typecheck, production build | clean |
| E2E in Chromium (`scripts/e2e.cjs`) | passes twice in a row; see below |
| Cross-implementation crypto | the client opens blobs the server sealed; a wrong context, tampering or the wrong recipient are each rejected |
| axe-core, WCAG 2.1 AA | no violations on any screen, including Welcome, sign-up, kit, all Owed screens and the legacy Security Center |

The E2E run covers:

- No plaintext on the server.
- A linked institution: its token encrypted, its sealed blobs consumed, no balances in
  plaintext.
- Secret Key on a new device.
- Rollback and relabel detection.
- Recovery.
- Zero page errors.

## Bugs found and fixed along the way

- **Debt property test generator.** It could build a debt that can't be paid off inside the
  planner's 600-month horizon, e.g. $6,000.01 at 0% with a $10 minimum. The planner was right
  to report "never pays off". The generator now guarantees payoff.
- **Duplicate accounts.** Connecting an account you had typed in counted it twice. This inflated
  net worth and pulled Zero Day five months early in the sample. Matching items are now adopted
  instead.
- **Invisible text.** A CSS specificity bug made the move card's title and "I did this" label
  invisible.
- **CSS variable collision.** The new and old stylesheets both define variables with the same
  names, which caused contrast failures in the legacy Security Center.
- **Self-review of the link routes.** Two gaps turned up. Links per user were uncapped; they're
  now capped at 20. Deleting the account didn't revoke provider tokens; it now does, first.
- **Silent e2e exit.** When the server refused to start, the e2e exited 0 without running
  anything. It now fails loudly.

## Assumptions to check

- **Sandbox only.** No real bank data provider is connected. A real one needs a contract, its
  security review, read-only scopes and a KMS-held `LINK_TOKEN_KEY`.
- **Reference figures.** See "Figures checked" below. The 3-month T-bill benchmark (4.2% as of
  2026-11-06, FRED) is still unverified: FRED isn't on the allowed hosts.
  `client/src/engine/reference.ts` marks it secondary, and the app says so under "About these
  figures".
- **The streak counts only logged actions.** It is derived from when moves were marked done or
  set aside, so a week with nothing to act on still breaks it. Whether that feels fair is a
  question for interviews.
- **No paywall or pricing.** The $79 price on the canvas Welcome screen isn't shown. Pricing is
  a Phase 0 test.

## Forgotten money (F7)

Added after your question about more value. Found on Home ("Look for money in your name") and
under You.

- **Unclaimed property.** Add each state you've lived or worked in. Owed links the official
  free searches: the NAUPA multi-state search and the state directory. You record what the
  search showed. A find becomes a move; claiming it captures it, once, as one-time money.
  States are worth searching again after a year, and Owed prompts for that.
- **Old workplace plans.** Add past jobs. Owed links the Department of Labor's Retirement
  Savings Lost and Found and explains the W-2 box 12 check. A confirmed balance becomes a move;
  "It's back in view" adds the plan to Worth. The options are described (leave it, move it,
  roll it to an IRA) and a rollover is never recommended, which keeps us out of fiduciary
  territory.
- **Honesty.** Nothing is counted before an official search shows an amount. Owed never sees
  the search itself: links open the official sites, and only what you record goes into the
  encrypted vault. The e2e checks that state names and amounts never reach the server in
  plaintext.
- **Verification:** see "Figures checked" below. Only missingmoney.com is still unverified.

## Student loans (F11, plus a pointer)

- **Student-loan match (F11).** Since 2024 a 401(k) can match student loan payments as if they
  were contributions (SECURE 2.0 §110). Owed asks one question: "Does your plan offer it?" If
  yes, the match the user is missing splits between F11 (earned by loan payments they already
  make, no take-home cost) and F1 (the rest, earned by contributing more). A property test
  checks that the two together never exceed the missed match. Maya's whole $1,860 moves to F11,
  so her match no longer costs take-home pay. Enrolling confirms it.
- **Repayment options: a pointer, not a number.** Anyone with student debt sees a note under
  their loans in Worth pointing to the official Loan Simulator on studentaid.gov, including
  Public Service Loan Forgiveness. Federal plans changed in 2025–26 and PRODUCT_SPEC defers
  comparisons until there's a dated rule table, so Owed doesn't estimate them.
- **Fixed on the way:**
  - The "One answer unlocks more" questions sent people to a profile editor that had no
    benefits fields, so the HSA question couldn't be answered. All questions (savings rate,
    spending, HSA deposit, student-loan match) are now answered in place on Home, and the HSA
    one accepts "None".
  - A latent bug read the item code from the key's first two characters, so F11 would have been
    filed as F1.

## Figures checked (after you widened the network)

Read from the primary source on 2026-12-05:

| Figure | Source | Result |
|---|---|---|
| 2026 standard deduction | Rev. Proc. 2025-32 §4.14 | matches: $16,100 / $32,200 / $24,150 |
| 2026 Saver's Credit AGI limits | Notice 2025-67 | all nine limits match |
| 2026 EITC table | Rev. Proc. 2025-32 §4.06 | added; a test checks the §32(b) rates reproduce it |
| EITC age rule, qualifying child | irs.gov EITC pages | 25 to 64 without a child |
| Education credits | irs.gov comparison page, Publication 970 | $2,500 / 40% refundable; $2,000; $80k–$90k ($160k–$180k joint) |
| Retirement Savings Lost and Found | lostandfound.dol.gov | correct site (sign-in through Login.gov) |
| State unclaimed property directory | unclaimed.org | correct site (NAUPA) |

Still open:

- **missingmoney.com** blocks automated requests, so check it by hand in a browser.
- **studentaid.gov** drops automated connections, so the Loan Simulator pointer is still
  unchecked.
- **The 3-month T-bill benchmark** is still unverified, because FRED isn't an allowed host.

**Changed because of the check:** the forgotten-money copy said a plan can cash out a balance
"under $7,000". That's the SECURE 2.0 §304 figure, but the IRS's own page still says $5,000.
Rather than pick one, the copy now says "a small balance", and the number is gone from the code.

## Tax moves (F12, F13, and a withholding note)

- **Earned Income Tax Credit (F12).**
  - **Inputs.** Up to three questions, asked in place: how many children lived with you,
    whether last year's return had the credit, and household income if you file jointly
    (a spouse's pay can't be guessed).
  - **When it's counted.** Only if last year's return didn't include the credit. Tax software
    usually claims it for people who file, so counting it otherwise would count money they'd
    get anyway.
  - **How it's calculated.** Where the IRS table rounds to $50 bands, Owed takes the lower
    figure.
  - **What it tells you.** It points to Free File, VITA and the IRS's EITC Assistant. It also
    mentions that people can still claim the credit for up to three earlier years, without
    counting that money.
- **Education credits (F13).**
  - **Inputs.** Tuition paid this year, and whether it's for one of the first four years of
    college.
  - **Which credit.** That answer picks American Opportunity or Lifetime Learning. "Not sure"
    gets the smaller one.
  - **No double counting.** The education credit and the Saver's Credit can't both count the
    same tax. They share one estimate of your income tax: education first, as on Schedule 3.
    If you set the education credit aside, the tax it would have used goes back to the
    Saver's Credit. A property test checks this.
- **Withholding.** This is a note on Home, not a move. A refund is your own overpaid tax, so
  Owed explains it, links the IRS Tax Withholding Estimator, and never counts it.
- **One-time money on its own line.** The Home headline is now yearly money only. One-time
  money (tax credits, claimed unclaimed property, found 401(k)s) shows on its own line below it,
  claimed and waiting, so a credit captured once no longer inflates "found every year".
- **Filing comes first.** Both credit moves say to mark them done only once the return is
  filed: a 2026 credit can't be claimed until filing season opens.
- **Checked.**
  - 17 new tests.
  - A Chromium walk on Maya: answered the questions, opened the American Opportunity move
    ($2,250 on $3,000 of tuition), captured it and opened the withholding note. axe found no
    violations on any screen, and there were no page errors.
  - The full e2e passes.
  - The server's database never contains tuition, children or credit names in plaintext.

## Subscriptions and bank fees from transactions (F6, F14)

The last item from the "more value" list.

- **Opt-in per institution.** Under All accounts, each bank or card gets a switch: "Find
  subscriptions and fees in transactions". It's off by default. When on, the server fetches 120
  days of transactions and seals them with the balances.
- **The device reduces, then discards.**
  - The device finds charges from the same merchant at a steady weekly or monthly rhythm, at
    least three times and at a steady amount. Groceries and coffee don't qualify; rent,
    transfers and pay are left out.
  - It also totals fees by kind.
  - The vault keeps only the merchant, the monthly cost, the last charge date and the fee
    totals, never the transactions. A test checks that grocery and coffee names never reach
    the vault.
- **Recurring charges screen.** It lists every active charge with its monthly cost, and flags
  price rises: "Went up from $13.99 to $15.99 on Oct 8". Each charge has "I cancelled it" and
  "Keep", and you can add one by hand. A charge you typed in is matched to the one found in
  transactions, not duplicated. Following the spec, cancelling is what counts as found.
- **Charged after you cancelled.**
  - If a cancelled charge shows up again more than three days later, it stops counting as
    captured and becomes an open move: get the charges back, dispute them with the card issuer
    if needed. In the sandbox, Maya's gym membership "cancelled" in July is still charging.
  - Owed doesn't just log a cancellation; it watches for the next charge.
- **Bank fees (F14).**
  - **How it's counted.** A monthly fee seen at least twice counts for a year. Overdraft and
    ATM fees count only as charged, never projected.
  - **The steps.** Ask for a refund, find out what waives the monthly fee, and turn off
    overdraft coverage for debit card and ATM purchases (banks need your opt-in to charge
    those fees). No bank is named.
  - **When it's shown and confirmed.** Only if a fee was charged in the last 60 days. It's
    confirmed when two months pass without one.
- **Turning it off** forgets what the transactions showed, except charges you acted on, and the
  server drops anything sealed but not yet collected. Toggling can't be used to make the server
  call the provider more than once a minute per link.
- **Checked.**
  - 17 client tests and 3 server tests.
  - The e2e now turns transactions on for the sandbox bank. It confirms the switch is off by
    default, that the sealed blobs are consumed, and that no merchant or fee name sits on the
    server in plaintext.
  - A Chromium walk through Accounts, Home, Recurring charges, the still-charging move and the
    fees move: axe found no violations and there were no page errors.
  - THREAT_MODEL T8 and PROTOCOL §12 cover transactions.

### Spending, suggested from transactions

The payoff move (F3) needs monthly spending, and that question was the most common blocker.
With transactions shared, the question offers "Use $2,436 a month, from your transactions":
money out averaged over the window, without transfers, so a card payment isn't counted on top
of the card's purchases. It's a suggestion the user taps, never filled in silently. Checked in
Chromium on a fresh account (onboarding, card and bank connected, both shared): one tap
answered the question and the card payoff move appeared. axe found no violations.

## Money calendar

Also from the "more value" list: the benefits calendar, broadened to every date that matters for
the user's own moves.

- **What's on it, for the next 12 months.** Each date is fixed by law or comes from the user's
  own data:
  - Set the 401(k) rate before the first paycheck (if the match move is open).
  - Check withholding (each January).
  - W-2s arrive by January 31, plus the 1098-T if tuition was paid.
  - The 2026 filing deadline, April 15, 2027. It names the tax moves to claim on that return,
    and notes that refunds with the EITC can't come before mid-February.
  - The last day for 2026 IRA and HSA contributions, naming only accounts the user has. It
    mentions the Saver's Credit only when it applies.
  - Open enrollment, once the user picks the month, with a checklist built from their open
    items.
  - Searching a state again a year after the last search.
  - Renewals of monthly charges in the next month, so you can cancel before you're charged.
- **Home** shows the next two dates under "Coming up".
- **Add to calendar.** One date or all of them, as a standard .ics file built on the device.
  Nothing is sent anywhere. The screen notes that calendar entries are visible to whoever can
  see your calendar.
- **The filing deadline** is computed from IRC §6072(a): April 15, 2027 is a Thursday, so it
  doesn't move.
- **Checked.**
  - 10 tests, including RFC 5545 folding at 75 octets with multi-byte text, escaping, and CRLF.
  - A Chromium walk that downloads the file and checks its contents: axe found no violations.
  - The walk caught two wrong claims, both fixed: the April entry said "IRA and HSA" for a user
    with no HSA yet, and mentioned the Saver's Credit to someone over its income limit.
- **Fixed in self-review: calendar-file injection.** Merchant names come from the bank data
  provider and end up in calendar entries. The escaping handled newlines but not a lone
  carriage return, which some calendar apps treat as a line break, so a crafted name could
  have added extra lines to the file. Every line break (CR, LF, Unicode separators) is now
  escaped and other control characters are dropped. A test feeds a name built to inject an
  event and checks for one event, one summary and no stray CR.
- **Not built:** push reminders. They still need a native shell or a web-push service; the
  calendar file covers the same need for now.

## "Why this works" and visible sources

From the positioning research: young people already get money help from social media and AI,
so Owed has to beat a generic tip, not an advisor.

- **Why this works.** Every move now opens with the idea behind it, in at most three plain
  sentences, next to the user's own number: why the match is part of your pay, why card
  interest compounds, why the state holds unclaimed money. Tests keep the text general (no
  products, no "buy" or "sell", no "you should") and short.
- **Sources on the move.** Where an official rule backs the number or the steps, it's shown
  under the explanation with a badge:
  - **"Checked" with a date** for those read from the official text: the EITC, education
    credits, Saver's Credit and forgotten-money sources.
  - **"Not yet checked"** for those this session couldn't reach. These are the Treasury-bill
    benchmark, the Fair Credit Billing Act (card disputes), Regulation E §1005.17 (overdraft
    opt-in) and SECURE 2.0 §110 (student-loan match).

  Moves based only on the user's own figures, like their match formula or balances, show none.
- **To verify by hand:** the three legal citations marked "Not yet checked". The rules are
  well established, but nobody has read the text from here. *(Done 2026-12-05: see "Legal
  citations checked" below.)*
- **Checked.** axe on every move screen walked; it caught a contrast failure on the "Not yet
  checked" label, now fixed.

## Changing jobs (F15)

From the positioning work: a job change is the moment young professionals lose the most money
at once, and the moment they're most likely to look for help.

- **Money at stake (F15).** Two leaks get a dollar figure, from numbers the user reads off
  their plan:
  - **Vesting.** Match that vests within 120 days after the last day is shown with the gap in
    days. It counts as captured only when the last day is on or after the vesting date. Owed
    gives no advice on when to leave; the trade-off is named and left to the user.
  - **Health FSA.** A balance not spent by the last day is usually lost, so it's shown until
    then. Run-out periods and COBRA are mentioned.
  - Both are one-time and counted once.
- **Checklist, before and after.** Before the last day: vesting, FSA, records, and health
  coverage (60 days to elect COBRA). After starting:
  - enrolling, with a warning when automatic enrollment sits below the match;
  - the old 401(k), with options described and none recommended, plus warnings about the
    cash-out tax and small balances being moved out;
  - the $24,500 limit for 2026 (from Notice 2025-67, read from the IRS text), which applies
    per person across both plans, shown only to people contributing at least half of it;
  - a new W-4;
  - asking about a student-loan match and an employer HSA deposit.
- **Switch Owed to the new job.** This relabels the old plan "401(k) at <old employer>" so it
  stays in Worth. It also resets contribution, match and the employer-specific benefit
  answers. The old employer's captured match, HSA and student-loan entries keep counting
  under their own key, so the new job's unclaimed match shows as a new move rather than
  "already captured".
- **Calendar.** Adds the last day (with the FSA reminder) and the start date.
- **Switching early.** If you switch Owed to the new job before your last day, the vesting and FSA moves, the Home card and the last-day date stay until that day passes. Without a last day, the FSA reminder ends at the switch.
- **Checked.** 16 new tests (187 client tests in total). The e2e now runs a job change and
  confirms the employer name, the FSA move and the dates never reach the server in
  plaintext. An axe walk on a phone-sized screen found no violations.
- **Caveat:** like everything since the spec, this was built ahead of the concierge audit;
  the audit is still what decides whether these moves matter to real users.

## When to get a pro

From the positioning research: Owed sits between doing nothing and paying an advisor, so it
should say plainly when a person is worth more than an app. Nothing here counts as Money Found.

- **Signals from the user's own numbers, with round thresholds stated in the text:**
  - **Nonprofit credit counselor (urgent).** Shown when the user is short each month with debt
    payments due, or when card and personal loans exceed half of yearly pay. It warns that
    debt settlement is not counseling. This is the only urgent signal; it shows on Home,
    above the week's move (GUARDRAILS G-18, G-7).
  - **Student loans.** With $50,000 or more owed, the user is pointed to their servicer and
    studentaid.gov, which are free. It says plainly that paying someone to enroll in a
    federal plan is paying for free paperwork.
  - **Tax professional.** Shown for variable pay (it may be contract work with quarterly
    estimated tax), an old 401(k) being moved, or education credits alongside children. It
    names enrolled agents, CPAs and PTINs, and mentions free VITA sites.
  - **Fee-only fiduciary planner, for one session.** Shown for an old-plan decision of
    $50,000 or more, or $100,000 or more invested. It includes vetting questions (fiduciary
    in writing, how they're paid, BrokerCheck, SEC adviser search, the CFP Board's list).
  - **Estate attorney for a will.** Shown when someone depends on the user. It also says to
    check beneficiaries, which override a will.
- **Also on the screen:** a list of what nobody needs to pay for. It names kinds of
  professional and never a firm, and says Owed is paid by no one it mentions.
- **Checked.** 6 tests (193 client tests in total). An axe walk on a phone-sized screen
  covered Home and the new screen, with no violations.
- **Found while checking, not changed:** for someone short each month, the week's move is
  still "claim your match", which lowers take-home pay. The counselor card now comes first,
  but the match move itself doesn't look at cash flow. Whether it should step back in that
  case is a product decision.
- **Not verified from here:** the organisations and tools named (NFCC, VITA, BrokerCheck,
  the SEC adviser search, the CFP Board's list) are well known, but no page was read.

## Audit kit and a practice run

The concierge audit is still what decides whether to build further. This gets it ready to run.

- **Owed runs each session** ([CONCIERGE_AUDIT.md](strategy/CONCIERGE_AUDIT.md)): one vault
  per participant on the facilitator's device, numbers typed in, nothing linked. The checklist
  now covers every move built since the plan was written (F11–F15, fees, old plans, the pro
  signal). When the facilitator disagrees with Owed, that is recorded as a finding.
- **Recruiting** ([AUDIT_RECRUITING.md](strategy/AUDIT_RECRUITING.md)): a screener for the
  first five years of work, a target mix by situation, and outreach messages that promise no
  dollar figure.
- **Scoring:** `scripts/audit-score.ts` reads the tracker and checks it against the go bars,
  with yearly and one-time money kept apart and F8 never counted. Its tests
  (`npx tsx --test scripts/audit-score.test.ts`) include quoted amounts, and an empty
  template scores nothing and claims nothing.
- **Practice run** ([AUDIT_DRY_RUN.md](review/AUDIT_DRY_RUN.md)): 18 invented profiles
  through the real engine, labelled as not evidence. It led to two fixes:
  - **Idle cash (F2)** needs at least $25 a year before it shows, after $3–$12 moves appeared
    on most profiles.
  - **The tax-pro signal** no longer fires for any old 401(k).

  It also confirmed that the EITC age floor and the Saver's Credit limit work, and showed the
  match move is the only money found for someone short each month.
- **Research:** STRATEGY.md has a section on the advice gap, with every figure marked as not
  yet checked against its source.

## Short each month: the match waits

Decided after the practice run: for someone spending more than they take home, raising a 401(k)
contribution (F1) lowers take-home pay, so it shouldn't be what Owed leads with.

- **Held, not hidden.** F1 stays on the list and keeps its value, but it's marked held. It sorts
  after every other move, it's never this week's move, and the new-year calendar reminder is
  dropped while it's held.
- **The reason is visible.** On Home it reads "Once your month balances". On the move itself,
  a note gives the monthly gap and the most it would lower take-home pay, with a button to
  free help (When to get a pro). The nonprofit counselor card leads Home.
- **It lifts itself.** Once spending and debt payments fit within take-home pay, F1 leads
  again; nothing to reset.
- **Checked.** 4 new tests (197 client tests in total), including the ordering property: by
  amount, with held moves after the rest. An axe walk of Home and the move while short found
  no violations.
- **Audit price settled at $29,** refunded on request. The interview script and recruiting
  messages now say the same.

## Questions asked: let the audit decide on AI

Decided: no AI chat feature for now. A general chatbot would send people's numbers to a model
provider, can be confidently wrong where every move is rule-based and sourced, and moves toward
personalised advice. Instead, the audit records what people actually ask.

- **New tracker column, `questions_asked`.** Every question a participant asks, tagged
  `where:` (where do I find this number), `what:` (what should I do about something Owed has no
  move for), `move:` (about a move) or `other:`. Each participant also has a `Q` row for
  questions about no move; it is never counted as money.
- **The scorer tallies them**, per tag, by question and by participant, and lists every
  `what:` question verbatim. CONCIERGE_AUDIT.md says what each result means: mostly `where:`
  makes the case for a document reader, mostly `what:` gives a chat feature its scope, mostly
  `move:` means fix the explanations, few means build neither.
- **Checked.** 3 new scorer tests (6 in total), including one that the shipped template still
  parses and scores nothing.

## Investing preview (investor demo only)

Built to show where Owed could go; not for real users until counsel answers C11 in
COUNSEL_QUESTIONS.md. Off by default: open the app with `?preview=1` to turn it on for that
browser (`?preview=0` turns it off). Then You → Investing (preview).

- **What your funds cost.** For each investment account with holdings: balance × the funds'
  expense ratio, in dollars a year. Facts about the user's own money.
- **Funds named for your retirement year.** The target-date vintage nearest the year the user
  reaches their stated retirement age, and what such a fund does. No provider named.
- **Widely held ETFs.** Ten funds in five categories, the same funds for everyone; only the
  order of categories follows the user's age band. That ordering is the part most likely to
  count as a personal recommendation. Tickers and fees are **sample data, not checked**,
  labelled on screen; the real version needs a licensed data feed.
- **It breaks a promise on purpose.** The deck and the app say Owed "names no funds". The
  preview is the one place that does, which is why it stays behind the flag.
- **Checked.** 3 engine tests (200 client tests in total), including that every age sees the
  same funds. An axe check of the screen found no violations; no page errors.

## Six-week plan: the audit kit, employer interviews, counsel brief

The next milestone is evidence, not features. These are the parts that aren't recruiting.

- **Year two.** New tracker column `found_again_next_year`: would this money show up again next
  year without a new life event? The scorer reports the median per participant, to compare
  with the $79 renewal. A 30-day follow-up question checks the facilitator's guess.
- **Employer plan facts.** New sheet, `employer-plan-facts.csv`: one row per plan, no
  participant ID. Match formula, vesting, HSA deposit, where it was found and **minutes to
  find**. `scripts/plan-facts.ts` summarises it; this tests whether a shared plan database (the
  likeliest moat) would save people real effort.
- **Employer interviews.** EMPLOYER_INTERVIEWS.md: five conversations with people who run
  benefits, with a go bar for testing the employer channel.
- **Counsel brief.** COUNSEL_BRIEF.md: current facts (the regulatory memo's §2 is out of date)
  and four questions first. New C13 asks whether the **$29 sessions themselves** are paid
  advice; the audit guide now says not to take payment until that's answered. New C12 covers
  sharing employer plan facts.
- **Checked.** 9 script tests (4 new), including that blank minutes aren't counted as zero.

## Edge-case practice run and fixes

Twenty more invented profiles at the edges of the target user (gig work, two jobs, a 403(b)
without match, zero income, typos, low earners with children, odd job changes), run by
`scripts/audit-edge-run.ts`; write-up in [AUDIT_EDGE_RUN.md](review/AUDIT_EDGE_RUN.md). No
crashes or broken numbers; six problems, five fixed:

- **Numbers that can't both be right** (take-home above gross pay, a contribution above 25%)
  now hold all new moves behind one question at the top of Home, instead of showing a
  $37,356-a-month payment step or a Saver's Credit from a typo.
- **Two jobs:** a one-tap question, "how much of your pay is from the job with the 401(k)?",
  sizes the match on that pay. New `retirement.planPayAnnual`.
- **Contributions** are capped at the $24,500 limit when estimating income for tax credits.
- **Cash buffer** is three months with no pay, two when pay varies, one otherwise.
- **Nothing found** gets its own message, not "everything is done or set aside".
- Not fixed: the Saver's Credit for low-income parents with several children may add nothing
  once child credits are counted. Needs a tax reviewer.
- **Checked.** 215 client tests (15 new, `edgeFixes.test.ts`); the take-home check and the
  two-jobs question walked through in the browser.

## Legal citations checked

The three citations marked "Not yet checked" were read from official text on 2026-12-05 and
now show "Checked" with that date. law.cornell.edu and congress.gov aren't reachable from this
environment, so the sources were the Office of the Law Revision Counsel's US Code XML (release
point Pub. L. 119-149) and the eCFR API (title 12 as of 2026-12-02).

- **F6, 15 U.S.C. §1666**, "Correction of billing errors": Title III of Pub. L. 93-495, known
  as the Fair Credit Billing Act. Label changed from "credit card billing disputes" to
  "correction of billing errors on credit accounts", closer to the section's scope.
- **F14, 12 CFR §1005.17(b)**: no overdraft fee on an ATM or one-time debit card transaction
  unless the consumer opted in. Matches the label as written.
- **F11, SECURE 2.0 §110** (Pub. L. 117-328, div. T): added 26 U.S.C. §401(m)(4)(A)(iii) and
  (m)(13), under which an employer contribution made on account of a qualified student loan
  payment is treated as a matching contribution, for plan years beginning after December 31,
  2023. The old label said the loan payments are treated as elective deferrals, which isn't
  the statute's wording; corrected.
- The Treasury-bill benchmark stays "Not yet checked" (a market figure, not a rule).

## Suggested next steps

1. Run the concierge audit and interviews with the sample profile and the real app side by side.
2. Choose a data provider and work out what its contract and security review need.
3. Check missingmoney.com, the studentaid.gov pointer and the T-bill benchmark by hand.
4. Lock-screen nudges (canvas board 9) need push notifications, which in turn need a native
   shell or a web-push service. They are not built.

## Which idea would people use first

Added a last step to the concierge session: after the top three actions, show five ideas
(benefits decoder, offer comparison, do it with me, an assistant that uses your own numbers, a
yearly recap) and ask which they'd open first. New tracker column `first_feature`; the scorer
tallies it, lists missing and unrecognised answers, and has a test. Read it with the
questions-by-tag count: together they decide what comes after the core.

## Slimmer Home

Home went from about 2.8 phone screens to 1.6 with the sample numbers. Nothing was removed,
only folded:
- The open questions come one at a time, with dots for how many are left and "Ask me later".
- Subscriptions, forgotten money, the next calendar item, Zero Day and the monthly recap are
  now compact tiles instead of full-width cards and a "Coming up" list.
- "Also waiting" and "Captured" fold into one row ("3 more moves waiting · +$1,404") that
  opens the full list. Captured money still shows in the hero bar.
- Kept as they were: the hero, this week's move, the check card, the free-help card, the
  weekly rhythm and the job-change card.

The end-to-end test typed a $5,600 monthly take-home against $62,000 gross; the input check
added in the edge-case fixes rightly held every move, which broke the forgotten-money step.
It now uses realistic numbers ($3,850, then $3,950) and passes in full.

## Pay stub reader

"Read a pay stub" on Home: pick the PDF from a payroll site, or paste its text. The PDF is
read in the browser with pdf.js (loaded only when a file is picked); nothing is uploaded. The
parser (engine/payStub.ts) looks for labels, not positions: gross and net pay, the 401(k)
deferral (pre-tax and Roth added together), the employer's 401(k) and HSA lines, HSA and FSA
deductions, and the pay frequency (stated, or worked out from the period dates). From those it
works out yearly pay, monthly take-home, the contribution rate and the employer HSA deposit.

The review screen shows each number with the line it came from, "Read" or "Worked out", and
what Owed has now; the user can edit or untick each one, and sees which moves change before
saving. Overtime, bonus or commission on the stub is flagged, since that period isn't typical.

Honesty fix found while testing: a stub that shows an HSA already open closed the HSA move, and
the app then counted its $500 as captured. Saving a stub now drops the log entry for any move
the stub shows was already in place, so only money the user acted on counts. Tested
(payStub.test.ts) and checked in the browser.

Also fixed: the build's integrity hashes were computed before Vite finished rewriting the main
script, so adding a lazily loaded module made the browser refuse the app. Hashes are now taken
from the files as written. The end-to-end test gains a pay-stub step and checks that nothing
from the stub reaches the server in readable form.

Tested on four synthetic stubs written in common payroll layouts, not real ones. Photos and
scanned PDFs aren't read yet (no text layer); that needs on-device OCR and a security-policy
change for WebAssembly.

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
| Unit and property tests | 120 client + 21 server, passing |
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
- **Reference figures from secondary sources, not yet verified against the primary page:**
  - 3-month T-bill benchmark: 4.2% as of 2026-11-06 (FRED).
  - 2026 Saver's Credit bands: IRS Notice 2025-67.
  - 2026 standard deduction: Rev. Proc. 2025-32.

  `client/src/engine/reference.ts` marks all three as secondary, and the app says so under
  "About these figures".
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
- **Not verified:** this session's network blocks missingmoney.com, unclaimed.org,
  lostandfound.dol.gov and dol.gov. The three URLs and the $7,000 cash-out limit (SECURE 2.0
  §304) are from my knowledge, so `reference.ts` marks them secondary, and the app lists them
  under "About these figures" once you use the feature. Check them before launch.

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

## Suggested next steps

1. Run the concierge audit and interviews with the sample profile and the real app side by side.
2. Choose a data provider and work out what its contract and security review need.
3. Verify the three reference figures against their primary sources.
4. Lock-screen nudges (canvas board 9) need push notifications, which in turn need a native
   shell or a web-push service. They are not built.

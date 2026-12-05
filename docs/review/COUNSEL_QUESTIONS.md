# Questions for counsel

Start with [COUNSEL_BRIEF.md](COUNSEL_BRIEF.md): current facts, and the four questions to ask
first (C13, C1–C3, C12, C11, C14).

Context: [REGULATORY_MEMO.md](../REGULATORY_MEMO.md) (facts, sources, every output phrase classified in
[copy-inventory.csv](copy-inventory.csv)). Each question says what we'd do with the answer.
The 11 phrases marked **COUNSEL** in the inventory map to M1–M8 in the memo.

## Securities law

**C1. Investment-adviser status.** On the facts in memo §2, is WellStack "advising others … as
to the advisability of investing in, purchasing, or selling securities" under Advisers Act
§202(a)(11)? Answer both cases:
- (a) today: free, with no revenue
- (b) with a paid subscription and no other changes

*Use:* decides whether we register, restructure or stay as is. Under IA-1092 §II.A.3, (b)
probably satisfies the compensation element.

**C2. Specific outputs (memo M1–M3).** For each output, does it fall within IA-1092's exclusion
for "a general recommendation to allocate assets in securities, life insurance, and tangible
assets," or does it cross into "specific investment advice"?
- M1: the match contribution-rate suggestion
- M2: the dollar savings target from the simulation
- M3: odds that change with the user-entered stock share

*Use:* we can reword or remove individual outputs without dropping the product.

**C3. Publisher exclusion.** Every output is personalized to the user's inputs. Is the
§202(a)(11)(D) "bona fide publication" exclusion (*Lowe v. SEC*, 1985) unavailable for that
reason? Does local-only computation, with no operator involvement per user, change the answer?

**C4. State law.**
- Do any state financial-planner, investment-adviser or "financial plan" title statutes reach
  M4's "builds you a prioritized financial plan"?
- Do state credit-counseling or debt-management statutes reach the debt payoff planner (M6)?
  It recommends an order and amounts, but takes no money and contacts no creditors.

**C5. Disclaimers (M8).**
- Are "WellStack provides educational financial guidance and is not a registered investment
  adviser" and the rewritten in-app footer accurate and sufficient?
- Where must they appear? Today they are in the footer, the landing page and the retirement
  page.
- If we are found to be an adviser, would IM Guidance 2017-02's disclosure items (memo §5)
  need to be shown in the app rather than in documentation?

**C11. Investing preview (demo only, `client/src/owed/Invest.tsx`).** Not shown to real users
until answered. It shows (a) the fee the user's own funds charge, in dollars a year; (b) the
target-date year that matches the user's stated retirement age; (c) a fixed list of ten widely
held ETFs, the same funds for everyone, with the order of categories changed by the user's age
band. Owed is paid by no fund or broker.
- Is (a), stating what the user's own funds cost and that broad index funds often charge under
  0.1%, advice "as to the value of securities"?
- Is (b), naming the target-date vintage from the user's own retirement age, a recommendation?
- Does ordering categories by age turn (c) into a personalised recommendation, even though the
  funds never change and nothing says "buy"? Would a fixed order, the same for everyone, fall
  within the publisher exclusion (C3)?
- Does naming tickers at all change the answer to C1, compared with describing fund types?
- What would a version that does filter by age require (registration as an adviser, state
  registration, Form ADV, fiduciary duty, books and records under C9)?

**C12. Shared employer plan facts.** Users could opt in to share facts about their employer's
plan (match formula, vesting, HSA deposit, student-loan match), stored apart from their
encrypted data and never linked to them. Is that personal information under state privacy laws
or the Safeguards Rule? What design keeps it that way (no account link, minimum employer size,
no timestamps)? Does it affect the "we can't read your finances" claims (C10)?
*Use:* decides whether the employer-plan database, Owed's likeliest moat, can be built.

**C13. Paid concierge sessions ($29).** A person runs Owed with one participant for 45 minutes,
for a refundable fee (details: COUNSEL_BRIEF.md, P1; CONCIERGE_AUDIT.md). Is that investment
advice for compensation, or state-regulated planning or credit counseling? Does it change if
it's free, or if the facilitator only operates the app? What consent and disclaimer text?
*Use:* needed before the first session.

## Employer channel (ERISA)

**C14. Owed offered as an employer benefit.** We may sell Owed to employers: the employer pays
a fee, its employees use the same app, and the employer sees only totals ("120 people raised
their contribution this quarter"), never an individual. The employer would pay from its own
funds, not from 401(k) or health plan assets. Owed would show the employer's match, vesting,
HSA and FSA rules, and at a job change the options for an old 401(k).
- Would the arrangement itself be an "employee welfare benefit plan" under ERISA §3(1), with
  plan documents, a summary plan description and Form 5500 filings for the employer? What
  structure avoids that, if anything (employee-paid, no employer endorsement, pure discount)?
- Would Owed be a plan fiduciary under ERISA §3(21)(A)(ii) by giving investment advice for a
  fee about the employer's 401(k): the contribution-rate suggestion, or the old-401(k) options
  at a job change (rollover advice)? Which version of the Department of Labor's fiduciary rule
  applies today, given the litigation over the 2024 rule?
- If the answer depends on who pays, does it change if a recordkeeper or benefits broker
  resells Owed rather than the employer buying directly?
- Is Owed a "covered service provider" needing §408(b)(2) fee disclosures to the plan?
- Does totals-only reporting to the employer raise any ERISA, HIPAA (for the HSA and FSA parts)
  or state privacy issue, and is there a minimum group size below which totals identify people?

*Use:* decides whether the employer channel is a contract and a sales motion, or a regulated
structure we'd need to build first. Needed before the first employer pilot, not before the
consumer launch.

## FTC Safeguards Rule and FTC Act §5

**C6. Is the Secret Key a second factor?** Under 16 CFR 314.2(k), MFA means two of knowledge,
possession and inherence. Does password + Secret Key qualify when:
- the SK is 160 random bits stored on the user's device,
- it can also be typed from a printed kit, and
- the server can't verify the two separately?

If not, would a Qualified Individual's written approval of it as "reasonably equivalent or more
secure" (§314.4(c)(5)) be defensible? *Use:* decides whether WebAuthn is a legal requirement or
a security improvement.

**C7. Financial-institution status.** Do we fall under §314.2(h) (see examples (xii)
"investment advisory company" and "credit counseling service") even if C1's answer is "not an
adviser"? *Use:* sets the scope of the written program, Qualified Individual and risk assessment.

**C8. Notification events.**
- Is a theft of ciphertext plus metadata only (THREAT_MODEL T1) a "notification event" under
  §314.2(m)?
- Is the metadata (usernames, timestamps) "customer information" that must be encrypted at
  rest under §314.4(c)(3)?
- Is serving malicious code that captures keys (T2) a notification event at the moment the key
  "was accessed"?

**C9. Retention and supervision without visibility.**
- The operator cannot see users' inputs or outputs. Can we meet record-keeping or supervision
  obligations that might apply under C1?
- Is not being able to retain the advice actually given a problem in itself?

**C10. Security claims (FTC Act §5).**
- Please review the rewritten claims (memo §3.1): "End-to-end encrypted", "our servers hold
  them only as ciphertext", "No password. No keys. No readable financial data."
- Is publishing THREAT_MODEL T2, the operator-can-serve-malicious-code caveat, enough to
  qualify them?

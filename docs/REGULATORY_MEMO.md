# Regulatory boundary memo

**Prepared for outside counsel. This is not legal advice and reaches no legal conclusions.** It
sets out the facts of what WellStack shows users, the primary texts that seem to apply, and
the questions counsel needs to answer. The questions are collected in
[review/COUNSEL_QUESTIONS.md](review/COUNSEL_QUESTIONS.md).

## 1. Sources

Retrieved and quoted for this memo:

| Source | What it is | File |
|---|---|---|
| Advisers Act §202(a)(11), 15 U.S.C. 80b-2(a)(11) | Definition of "investment adviser" | quoted inside IA-1092 (below); the US Code site was not reachable |
| SEC Release IA-1092 (Oct. 8, 1987) | Staff interpretation for financial planners and others giving "integrated advisory services" | `sec.gov/files/rules/interp/1987/ia-1092.pdf` |
| SEC IM Guidance Update No. 2017-02, *Robo-Advisers* (Feb. 2017) | Staff guidance on disclosure, suitability and compliance for automated advisers | `sec.gov/investment/im-guidance-2017-02.pdf` |
| FTC Safeguards Rule, 16 CFR Part 314 (as amended, 86 FR 70308) | Information-security program requirements for "financial institutions" | eCFR, Title 16 Part 314, current as of retrieval |

Not retrieved (cited for counsel to check):
- *Lowe v. SEC*, 472 U.S. 181 (1985), on the publisher exclusion.
- State investment-adviser, financial-planner and credit-counseling statutes.
- FTC Act §5 deception precedents on security claims.

## 2. Facts that matter

> **Out of date (December 2026):** written for an earlier version. Current facts and the
> corrections are in [COUNSEL_BRIEF.md](review/COUNSEL_BRIEF.md).

1. **Inputs.** The user types in income, spending, balances, debts, retirement-plan contribution
   and match percentages, a stock percentage, and retirement goals. No account links.
2. **Outputs.** An ordered list of steps with dollar amounts. Topics: cash flow, emergency fund,
   employer-match contribution rate, debt payoff order, retirement savings gap, savings goals.
   Also a health score and a retirement success probability from historical and bootstrap
   simulation.
3. **What it never outputs.**
   - It names no security, fund, fund category, ticker or manager.
   - It makes no allocation recommendation. The stock percentage is an input, labelled "WellStack
     doesn't recommend an allocation."
   - It places no trades and holds no custody.
4. **Where it runs.** All computation happens on the user's device. The operator cannot see
   inputs or outputs (THREAT_MODEL), so it cannot review, supervise or retain individual outputs.
   That cuts both ways for compliance; see question C9.
5. **Compensation.** None today: the MVP is free and has no business model. **Any** fee,
   subscription or referral revenue changes the analysis (IA-1092 §II.A.3, compensation element).

## 3. Phrase inventory and classification

**Method.**
- `scripts/extract-copy.ts` walks the TypeScript AST of every page, component and engine file.
  It emits each JSX text node and each prose string or template: **371 phrases** in
  [review/copy-inventory.csv](review/copy-inventory.csv).
- A keyword screen flagged 87 phrases for: advice wording, recommendations, guarantees,
  securities-adjacent terms, retirement-plan actions, directives, projections, security claims
  and absolute claims.
- Each flagged phrase was read and classified:

| Classification | Count | Meaning |
|---|---|---|
| **SAFE** | 350 | Labels, factual UI text, security statements true as implemented and tested, or guidance about cash, debt and budgeting that names no security |
| **SAFE-REWRITTEN** | 10 | Was on the wrong side; rewritten in this change (below) |
| **COUNSEL** | 11 | Needs a legal judgment, grouped as M1–M8 below |

### 3.1 Rewritten in this change

| Was | Now | Why |
|---|---|---|
| "Advice on your money." (hero headline) | "Plan your money." | "Advice" is the word §202(a)(11) turns on; the headline claimed the regulated activity |
| "…Our servers store ciphertext and nothing else." | "…our servers hold them only as ciphertext." | **False as written**: the server stores usernames, timestamps, KDF parameters and verifier hashes (THREAT_MODEL T1). FTC Act §5 deception risk |
| "No password. No key. No plaintext." | "No password. No keys. No readable financial data." | Same: "no plaintext" overstated, since usernames are plaintext |
| "Zero-knowledge isn't a slogan here — it's the architecture." | "Here's exactly what happens to your data — and, in the threat model we publish, what we can still see." | "Zero-knowledge" has no fixed meaning, and the operator can still serve malicious code (T2) |
| "Spot free money you're leaving on the table" | "See how much employer match you may be leaving unclaimed" | "Free money" ignores vesting and the take-home cost |
| "WellStack tells you what to do next" | "WellStack suggests next steps … and shows you the math and its sources" | Directive framing |
| "Inflation-adjusted projections against a 4%-rule target, with the monthly gap to close." | "How often your savings would have lasted across 1928–2025 US market history, and what raises the odds." | Stale (the engine no longer works that way), so it described a method not in use |
| "…using widely accepted planning principles." | "Every rule's source — or the fact that it's a judgment call — is documented. It doesn't recommend investments or allocations." | ADVICE_EVIDENCE shows several rules are judgment calls, so "widely accepted" was unsupported |
| "…not individualized investment, tax or legal advice." (in-app footer) | "WellStack computes educational guidance from the numbers you enter, using documented rules of thumb. It doesn't recommend securities or allocations and isn't tax or legal advice." | The old disclaimer contradicted the product, which *is* computed from the user's numbers. A disclaimer that's visibly untrue doesn't protect anyone |
| "Paying it off is a guaranteed return no investment can promise." | "Each dollar paid down saves that rate for certain; investment returns carry no such certainty." | Removes "guaranteed return" |
| "Next step: raise your 401(k) contribution from 3% to 5%." (landing illustration) | "Example step: contributing 5% instead of 3% would capture the full match." | Marked as an example, and phrased conditionally |

### 3.2 For counsel

**M1 — Employer-match contribution rate.**
- Wording: "Contributing 5% instead of 3% would capture the full match, costing about $X/mo of
  take-home pay." Title: "You may be leaving $Y/yr of employer match unclaimed."
- It is individualized and concerns money that will be invested in securities inside the plan.
- IA-1092 says advice "as to the advisability of investing in, purchasing, or selling
  securities … as opposed to … other funding media" is advice under §202(a)(11). It also
  excludes from "specific investment advice" "advice limited to a general recommendation to
  allocate assets in securities, life insurance, and tangible assets."
- *Question:* is a contribution-rate suggestion that names no security on the excluded side?
  It may be closer to that exclusion than to a security recommendation.

**M2 — Retirement savings target.**
- Wording: "Retirement: about $X/mo more to reach 85% odds."
- The amount comes from simulating the user's own stock/bond mix over historical returns. The
  app does not choose the mix.
- *Question:* does an individualized savings figure derived from securities returns count as
  advice "as to the value of securities," or as an "analysis or report concerning securities"?

**M3 — Stock allocation as an input.**
- The user enters it; the app states it does not recommend one.
- IA-1092 names "a recommendation that a client allocate certain percentages of his assets to
  … mutual funds" as specific investment advice. WellStack makes no such recommendation, but
  the simulation's odds change with the allocation the user enters.
- *Question:* could showing odds that move with the allocation be read as an implied
  recommendation? Possible mitigation if so: show odds only at the user's entered value, which
  is today's behavior, and never compare allocations side by side.

**M4 — "Financial plan."**
- Wording: "WellStack builds you a prioritized financial plan."
- IA-1092 §I describes financial planners whose programs include recommendations to "establish
  an individual retirement account, increase or decrease funds held in savings accounts, or
  invest funds in securities."
- *Question:* does "financial plan" language raise state financial-planner or adviser
  registration issues?

**M5 — Projections.**
- Wording: "Your money lasts to 95 in X% of simulated markets."
- Disclosures nearby: "Past returns don't guarantee future ones … ignores taxes, fees … treat
  it as a range, not a promise."
- IM 2017-02 asks registered robo-advisers to explain "the algorithmic functions," its
  "assumptions and limitations," and risks. The method is in ADVICE_EVIDENCE R6.
- *Question:* is that disclosure adequate and placed correctly, if WellStack were treated as an
  adviser or decided to register?

**M6 — Debt guidance and "credit counseling."**
- 16 CFR 314.2(h)(2)(xii): "An investment advisory company and a credit counseling service are
  each financial institutions."
- The debt payoff planner (avalanche/snowball order, monthly amounts) may look like credit
  counseling under some state statutes (not retrieved).

**M7 — Referral wording.**
- Wording: "A fee-only planner can review your retirement income options."
- There is no referral arrangement.
- *Question:* is the wording fine as is, or should it be more generic ("a licensed professional")?

**M8 — "Not a registered investment adviser" statement.**
- It is in the footer and the landing "honest trade-offs" section.
- *Question:* is the statement accurate and sufficient, and is anything required alongside it?

## 4. FTC Safeguards Rule (16 CFR 314)

**Does it apply?** It applies to "financial institutions," meaning businesses engaged in
activities "financial in nature" under BHC Act §4(k) (§314.2(h)(1)). The examples list
"investment advisory company" and "credit counseling service" (§314.2(h)(2)(xii)). WellStack's
activities sit near both, so **it is prudent to assume it applies** until counsel says otherwise.

| Requirement | Cite | Status |
|---|---|---|
| Written information-security program, Qualified Individual | §314.4(a) | Not in place. This is an organizational gap, not a code one |
| Written risk assessment | §314.4(b) | THREAT_MODEL.md is a technical start. It does not cover people, vendors or hosting |
| Encrypt customer information in transit and at rest | §314.4(c)(3) | Profile data: end-to-end encrypted on the client (exceeds the requirement). Metadata (usernames, timestamps): plaintext at rest in the JSON store. **Gap** unless disk or database encryption is added at deployment |
| **MFA "for any individual accessing any information system"** | §314.4(c)(5) | **Open question C6.** §314.2(k) defines MFA as two of: knowledge (password), possession (token), inherence. The Secret Key is 160 random bits stored on the user's device. It behaves like a possession factor on remembered devices, but it can be typed, so it can also be argued to be knowledge. The server cannot verify the two factors separately, because they are combined into one verifier. The rule allows "reasonably equivalent or more secure access controls" if the Qualified Individual approves them in writing. WebAuthn (THREAT_MODEL T6) would settle this |
| Disposal within two years of last use | §314.4(c)(6) | Account deletion exists. No inactivity purge yet. **Gap** |
| Notify the FTC of notification events involving ≥ 500 consumers, within 30 days | §314.4(j) | A ciphertext-only breach (T1) is arguably not a "notification event" (§314.2(m): unencrypted information). But data "is considered unencrypted … if the encryption key was accessed by an unauthorized person," which a T2 event would satisfy. An incident plan should treat T2 as notifiable |
| Small-institution exceptions | §314.6 | §314.4(b)(1), (d)(2), (h), (i) do not apply below 5,000 consumers. (c)(5) MFA and (j) notification still do |

## 5. SEC IM Guidance 2017-02, as a checklist

This guidance is written for *registered* robo-advisers. WellStack has not concluded it is one,
but the staff's three areas are a useful benchmark:

1. **Disclosure of business model and algorithm.** The guidance calls for "a description of the
   algorithmic functions," its "assumptions and limitations," and any circumstances where it is
   overridden. Covered by ADVICE_EVIDENCE (method, sources, judgment calls, known
   limitations), linked from the product's "honest trade-offs" copy. *Gap:* not yet shown in
   the app itself.
2. **Suitability and questionnaire adequacy.** The guidance asks whether questions "elicit
   sufficient information" and whether the adviser flags inconsistent answers.
   - The engine has some consistency checks: negative cash flow first, gross missing → no match
     math, retirees handled (C16).
   - There are no prompts for contradictory inputs, such as retirement age below current age.
   - The CFP® case set is the external test of whether outputs are suitable.
3. **Compliance program.** Covers testing of the code, cybersecurity, and supervision of
   changes. The test suite and this review packet are the technical part. No Rule 206(4)-7
   program exists.

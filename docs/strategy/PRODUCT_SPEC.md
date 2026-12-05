# Product spec: WellStack "Money Found" (draft for founder review)

Builds on decisions D1–D6 in [STRATEGY.md](STRATEGY.md). **Nothing in this spec gets built
until the concierge audit clears its bar** (STRATEGY, metrics table). Phase 0 is validation
only; no code.

## 1. The product in one flow

1. **Five-minute start.** Four questions:
   - salary
   - 401(k) contribution and the employer's match formula
   - cash in checking and savings
   - highest-interest debt

   That's enough to find the first item.
2. **Money Found feed.** A ranked list of opportunities. Each one shows $/yr, effort (5 min /
   1 hr / a weekend), confidence, and the exact steps to act.
3. **Capture.** The user marks an item done. With linked accounts, the app can confirm it
   automatically, for example when a contribution change shows up. The running total moves
   from *identified* to *captured*.
4. **What to do with it.** The existing order-of-operations engine directs the freed-up money:
   emergency fund, then debt, then retirement, then goals.
5. **Future you.** Net worth today next to earning power, and the existing history-based
   retirement odds.
6. **Year-end receipt.** "WellStack found you $X; you captured $Y." Designed to be shared.

## 2. Money Found catalog (MVP = ★)

Each item has a formula, a source, and a guardrail class from [GUARDRAILS.md](GUARDRAILS.md).
Thresholds that change every year (tax figures, rates) live in a dated data table with their
source. They must never be hard-coded.

| ID | Opportunity | Value counted ($/yr) | Data needed | Guardrail class |
|---|---|---|---|---|
| ★F1 | **Unclaimed employer match** | Match missed = match formula applied to salary − match received. **Supports tiered formulas** (e.g. 50% up to 6%), not just 100% up to N%. This closes the gap found in ADVICE_EVIDENCE R3 | salary, contribution %, match formula | M1 (counsel) |
| ★F2 | **Idle cash** | (cash above a 1-month buffer) × (benchmark rate − current rate). Benchmark = the current **3-month Treasury bill yield** (public, names no product), not a specific bank's rate | balances, current rate (or assume ~0% for checking) | Safe: general info, no product named |
| ★F3 | **High-interest debt** | Interest saved by avalanche + the surplus vs. minimum payments only (existing engine). A balance transfer is mentioned only as a generic option, with fee math, and names no card | debts | Safe; credit-repair line (G-5) |
| ★F4 | **Saver's Credit** | 10/20/50% of up to $2,000 of retirement contributions, by income and filing status (IRS figures for the tax year) | income, filing status, contributions | Tax info: general and statutory only (G-9) |
| F5 | **HSA setup** | Employer HSA contribution not received + contribution × estimated marginal rate (labelled an estimate) | high-deductible plan? employer HSA offer? | Tax info (G-9) |
| F6 | **Subscriptions** | Cancelled recurring charges, annualized. **Counted only once captured.** Found on the device in linked transactions (monthly or weekly, ≥3 charges, steady amount) or typed in; price rises shown. A cancelled charge that charges again stops counting and becomes an open "still charging" item | linked transactions (opt-in) or a manual list | Safe |
| F7 | **Forgotten money** | Unclaimed property an official state search shows, and balances left in old workplace plans. One-time, counted once; nothing counted before a search shows an amount. Plans: options described, rollover never recommended | user searches on official sites (NAUPA multi-state search and state directory; DOL Retirement Savings Lost and Found); Owed never sees the search | Safe (state); M1 counsel (old plans) |
| F8 | **Earning power** | Gap between pay and the median for the user's occupation and metro (BLS wage data). **Shown, never added to Money Found**, because it's speculative | occupation, metro, salary | Earnings claims (G-8) |
| F9 | Owned stuff: resale, renting out a car or spare room | Ranges with platform fees, insurance, wear and taxes shown. **Counted only once captured** | opt-in | Earnings claims (G-8); insurance (G-6) |
| F11 | **Student-loan match** | Employer match earned by treating student loan payments as contributions (SECURE 2.0 §110). Shares one pool with F1, so F1 + F11 never exceed the missed match. Counted only after the user says the plan offers it; confirmed by enrolling | one question; student debts' minimums | M1 counsel (plan feature) |
| F12 | **Earned Income Tax Credit** | 2026 EITC from Rev. Proc. 2025-32 §4.06 with the §32(b) rates; $50 IRS bands taken at the lower edge. Counted only when last year's return didn't include it (tax software usually claims it). Joint filers give household income first. Refundable, one-time | two or three questions: children, last year, household income if joint | G-9 tax info |
| F13 | **Education credits** | American Opportunity (first four years) or Lifetime Learning, for one student, phased out at $80k–$90k ($160k–$180k joint). The non-refundable part shares one tax estimate with F4, education first, so the same tax is never counted twice | tuition paid; first four years | G-9 tax info |
| F14 | **Bank fees** | Fees in linked transactions: a monthly fee seen twice counts for a year; one-off fees (overdraft, ATM) only as charged, never projected. Shown only if a fee was charged in the last 60 days; confirmed when two months pass without one | linked transactions (opt-in) | Safe (no bank named) |
| F15 | **Job change** | Two leaks with a figure the user gives: match that vests within 120 days after the last day (captured when the last day moves to or past the vesting date), and a health FSA balance spent before leaving. One-time, counted once. Plus a before/after checklist: COBRA, enrollment below the match, the old 401(k)'s options (described, never recommended; cash-out tax warned), the per-person $24,500 2026 deferral limit (IRS Notice 2025-67), W-4. "Switch to the new job" keeps the old employer's captured F1/F5/F11 counting under a separate key | a few facts about each job | M1 counsel (plan features; no employment advice) |
| — | **Withholding note** | A refund is the user's own overpaid tax: explained with a link to the IRS Tax Withholding Estimator, never counted | none | Safe |
| — | **When to get a pro** | Situations in the user's own numbers where a person beats an app: nonprofit credit counselor (short each month, or unsecured debt over half of pay; the only urgent signal, shown on Home), free federal student-loan help (≥ $50k), tax professional, one session with a fee-only fiduciary planner (≥ $50k decision or ≥ $100k invested), will and guardian. Kinds of professional only, never a firm; never counted | existing profile facts | G-7, G-18; no referral fees |
| F10 | Insurance re-shop | Generic "compare quotes" only. Names no carrier | — | Producer licensing (G-6) |

### Honesty rules for the Money Found number (non-negotiable; FTC substantiation, G-10)

1. **Identified ≠ captured.** Marketing and the guarantee use **captured** figures only.
2. **Counterfactual.** Count what *changes* because of the action. A refinance counts the
   interest saved, not the balance.
3. **Conservative.** When unsure, use the lower estimate. Show the assumption on tap.
4. **No double counting.** Money that moves from idle cash to debt payoff counts once.
5. **Annualized, labelled.** Mark each amount as yearly or one-time, and sum them separately.
6. **Expires.** A captured recurring saving counts for 12 months unless re-confirmed.

## 3. What happens to today's WellStack

| Keep | Change | Cut or demote |
|---|---|---|
| Protocol v2 encryption, threat model, audit packets | Overview becomes the Money Found feed | **Health score** as the headline. It's an unvalidated judgment call (ADVICE_EVIDENCE R8). Keep it only as a secondary indicator, or drop it |
| Order-of-operations engine (as "what to do with it") | Landing and copy rewritten for 22–28 (no "advice", no "leverage") | Any line that drifts toward "advice" (REGULATORY_MEMO) |
| Retirement simulation (as "future you") | Employer match input supports tiered formulas | |
| Debt planner | Onboarding: four questions to the first item | |
| Evidence standard: every rule sourced or marked a judgment call | Profile and vault schema gain an opportunity log (identified, captured, dates), encrypted like everything else | |

## 4. Net worth, shown carefully

- **Two numbers side by side:** "What you own today" (assets minus debts) and "Your earning
  power" (a range for the present value of expected earnings).
- Earning power is there to motivate and to explain why income and disability insurance
  matter. **It is never presented as something to borrow against** (D6).
- **Comparison defaults to "you vs. you".** Peer percentiles (Fed Survey of Consumer
  Finances by age) are opt-in.

## 5. Account linking under the hybrid privacy model (D1)

The goal is to link accounts without breaking the rule that stored data is readable only by
the user.

```
signup:   client creates an ECDH key pair; the private key is wrapped by the KEK (like the DEK);
          the public key goes to the server
link:     aggregator Link flow → server exchanges it for an access token
          (stored encrypted with server-side KMS: it has to sync without the user present)
sync:     server fetches balances/liabilities → encrypts ("seals") them to the user's public key
          (ephemeral ECDH + HKDF + AES-GCM) → stores the sealed blob → discards the plaintext
open app: client unseals → merges into the vault → re-encrypts under the DEK
          → server deletes the sealed blob
```

- **What changes in the threat model:**
  - The server and the aggregator see linked data *in transit*.
  - The server holds aggregator tokens, so a full server compromise could fetch *fresh* data
    until tokens are revoked.
  - Stored data is still readable only by the user.
  - Add this as attacker T8 in THREAT_MODEL. Exclude payloads from logs.
- **Minimize what we collect.** Phase 2 links balances and liabilities only. Transactions,
  used for subscriptions (F6), are a separate, explicit opt-in.
- **Honest copy:** "When you link an account, our data partner and our servers handle that data
  to sync it. We store it only in a form your key alone can open." No "we can never see it"
  for linked accounts.
- **Manual entry stays first-class** for users who don't want to link.

## 6. Pricing and paywall

- **Free:** onboarding, one full audit, the identified total, the top item fully explained.
- **Paid ($79/yr, test $49/$99):** the full ranked plan, capture tracking, life-event re-audits,
  account linking, year-end receipt.
- **Guarantee:** a refund if captured < fee at day 365.
  - The user claims it from inside the app, with no hoops.
  - Terms reviewed under G-11 and G-12.
- Renewal reminder 7–30 days before charging, as state automatic-renewal laws require.
  Cancel online in two taps.
- **Prefer web checkout over in-app purchase where store rules allow.** App stores take
  15–30%. Check the current Apple and Google policy.

## 7. Employer pilot (D4)

- **Offer:** WellStack free for employees, paid by the employer, around $3–5 per eligible
  employee per month. That price is a hypothesis.
- **Pitch to the employer:** higher 401(k) and HSA participation, and fewer financial-stress
  absences.
- **Privacy:** the employer gets **aggregate, anonymized participation numbers only**, never
  individual data. End-to-end encryption makes that promise technically true.
- **Pilot:** one employer with 50–500 staff, 90 days. Measure enrollment rate, Money Found per
  employee, and match-participation change.
- Workplace benefit programs can raise ERISA and benefits-law questions (G-13).

## 8. Later (only after retention is proven)

- Couples and household plan
- Tax withholding check
- F9/F10 at scale
- A "first job" checklist pack
- Student-loan repayment plan comparisons (rules change often; needs a dated source table)

## 9. Out of scope, permanently (brand and guardrails)

- Recommending specific securities, funds, allocations, cards, banks or insurers
- Affiliate, referral or lead-generation revenue (D3)
- Trading, crypto, margin, buy-now-pay-later, any "leverage" (D6)
- Credit repair or "fix your score" services (G-5)
- Gamifying spending or investing (streaks for trades, confetti for borrowing)

## 10. Build phases

| Phase | Scope | Gate to start |
|---|---|---|
| 0 | Interviews, concierge audit, landing-page pricing test | none, start now |
| 1 | Money Found engine on manual inputs (F1–F4, F8 display), new onboarding, feed, paywall, receipt | concierge median ≥ $300 and ≥ 50% capture |
| 2 | Account linking with sealed sync (§5), F5–F7, renewal flows, employer pilot | Phase 1 beta 30-day retention ≥ 40%; counsel sign-off on G-1, G-5, G-11 |
| 3 | §8 items | year-1 renewal data |

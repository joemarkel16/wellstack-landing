# Guardrails register

Each row: what triggers it, the rule as we understand it, how the design avoids or handles it,
and its status. **Not legal advice.** Every "Needs counsel" row goes to a lawyer. Sources
already retrieved and quoted are in [../REGULATORY_MEMO.md](../REGULATORY_MEMO.md). Items marked † are
from general knowledge, were not retrieved for this draft, and need checking before relying
on them.

Status:
- **Designed in:** the product avoids the trigger.
- **Needs counsel:** a legal answer is required before launch.
- **Open:** a decision or work item for us.

| ID | Area | Trigger in our product | Rule (summary) | Our approach | Status |
|---|---|---|---|---|---|
| G-1 | **Investment-adviser status** | Match % suggestion (F1), retirement savings target, any "invest" wording | Advisers Act §202(a)(11); SEC Release IA-1092 | No securities, funds or allocations named. Allocation is input only. Subscription revenue probably meets the "compensation" element | **Needs counsel** (COUNSEL_QUESTIONS C1–C3) |
| G-2 | Robo-adviser disclosure | Automated recommendations | SEC IM Guidance 2017-02 (aimed at registered advisers) | Publish the algorithm, assumptions and limits (ADVICE_EVIDENCE) and show them in the app | Open |
| G-3 | **FTC Safeguards Rule / GLBA** | We hold consumer financial information | 16 CFR 314: written program, Qualified Individual, risk assessment, encryption, MFA, FTC breach notice (≥ 500 consumers); GLBA privacy notice† | E2E encryption; threat model as the risk-assessment start. Still need the written program, Qualified Individual, MFA answer, privacy notice | **Needs counsel** + Open |
| G-4 | State privacy laws | Personal data of residents | California CCPA/CPRA and other state laws, mostly with revenue or volume thresholds; GLBA-covered data partly exempt† | Data minimization; E2E encryption; privacy policy | Needs counsel |
| G-5 | **Credit repair** | Any "improve / fix your credit score" feature | Credit Repair Organizations Act: no payment before services are fully performed, plus disclosure duties (15 U.S.C. 1679b)†; state laws | **No credit-score feature.** Debt payoff math only | Designed in |
| G-6 | Insurance | Recommending policies or carriers (F10) | State producer licensing for selling, soliciting or negotiating insurance† | Generic "compare quotes" only; no carrier named; no pay | Designed in |
| G-7 | Credit counseling / debt relief | Debt planner, distressed users | State credit-counseling and debt-management licensing†; FTC Telemarketing Sales Rule debt-relief provisions†. 16 CFR 314.2(h)(2)(xii) names credit counseling as a financial activity | Math and education only; never negotiate with creditors or hold funds; refer to nonprofit counselors (NFCC) in distress | Needs counsel |
| G-8 | **Earnings claims** | Earning power (F8), resale or renting out (F9), "make money" marketing | FTC Act §5 substantiation; FTC rules on earnings claims for money-making opportunities† | Ranges with costs and risks shown; F8 never counted; no "make $X/month" ads | Designed in |
| G-9 | Tax information | Saver's Credit, HSA, marginal-rate estimates | Statutory facts are fine. Individualized tax preparation or representation is regulated† | Statutory eligibility math with dated IRS sources, "estimate" labels, "confirm with a tax professional" | Open (yearly data-update process) |
| G-10 | **Deceptive claims (FTC Act §5; CFPB UDAAP)** | "Money Found", "pays for itself", "encrypted", "no conflicts" | Claims must be truthful and substantiated before they're made | Honesty rules in PRODUCT_SPEC §2; captured-only marketing; threat model published | Designed in; claim review before launch |
| G-11 | **Automatic renewal** | Yearly subscription | State automatic-renewal laws (California's strictest: clear consent, reminders, online cancellation)†. FTC "click-to-cancel" rule vacated in 2025† (check status); ROSCA still applies† | Explicit consent at checkout, pre-renewal reminder, two-tap online cancel | Needs counsel |
| G-12 | "Pays for itself" guarantee | Refund promise | Advertised guarantees must be honored as stated; terms clearly disclosed† | Simple in-app claim; based on captured savings; no hidden conditions | Needs counsel |
| G-13 | Employer channel | Employer pays for an employee benefit | Possible ERISA / benefits-law questions; employee privacy; no individual data to the employer† | Aggregate, anonymized reporting only; E2E keeps individual data unreadable to us too | Needs counsel |
| G-14 | Account aggregation | Linking accounts (Phase 2) | Aggregator contract terms; CFPB §1033 open-banking rule (under reconsideration and litigation when last checked†) | Sealed sync (spec §5); minimum data products; honest copy | Open |
| G-15 | App stores | iOS / Android subscriptions | Store payment rules and commission; rules on steering to web checkout vary by region and change† | Web-first PWA; check current policy before native apps | Open |
| G-16 | Accessibility | All UI | ADA's application to websites is unsettled†; WCAG 2.2 AA is the practical standard | Target WCAG 2.2 AA; include in usability testing | Open |
| G-17 | Age | Users under 18 | COPPA (< 13)†; contracts with minors | 18+ only, stated at signup | Designed in |
| G-18 | **User harm** (not law; brand) | Distressed, anxious or gambling-affected users | — | No leverage, trading, crypto or BNPL nudges; detect distress (negative cash flow, missed minimums) and switch to supportive tone plus nonprofit resources; "you vs. you" by default | Designed in |
| G-19 | Influencer marketing | Paid creators for 18–35 acquisition | FTC Endorsement Guides: paid creators must clearly disclose; claims they make are ours† | Creator contracts require disclosure and pre-approved claims | Open |
| G-20 | Product name and titles | Choosing the brand name, marketing titles | Non-banks generally may not call themselves a "bank"†; "investment adviser" and some state "financial planner" title rules†; FTC Act §5 (a name can itself be a claim, e.g. "guaranteed") | Name avoids bank, adviser/advisor, planner, wealth, invest, guaranteed; trademark clearance before launch (NAMING.md) | Open |

## Lines we never cross (from STRATEGY D3/D6)

1. Never get paid by a financial-product provider.
2. Never name a specific security, fund, card, bank or insurer as a recommendation.
3. Never encourage borrowing to invest, or use the word "leverage".
4. Never count money in "Money Found" that the user hasn't actually captured, in any
   marketing claim.

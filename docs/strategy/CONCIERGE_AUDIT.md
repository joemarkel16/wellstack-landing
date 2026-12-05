# Concierge Money Found audit (Phase 0)

Do by hand, for 20 people, what the product would do. This tests the riskiest assumption:
**is there enough money on the table to justify the fee?**

## Setup

- Participants: 20 from the interviews (ages 22–28, first job).
- **Charge $29.** Payment shows real willingness; free audits measure politeness. Refund
  anyone who asks.
- 45-minute session (screen share; they look things up, you don't log into their accounts).
  Follow up at 30 days.
- **Privacy:** don't collect account numbers, credentials or statements. Record only the
  figures needed below, under a participant ID. Keep the ID-to-name key separate and delete it
  when the study ends.
- **Guardrails apply** (GUARDRAILS.md): name no funds, banks, cards or insurers. Explain each
  opportunity as general information. Use "you could", not "you should".

## Session checklist

Work through each item in [PRODUCT_SPEC.md](PRODUCT_SPEC.md) §2 F1–F8. For each one, record
whether it applies, the inputs, the conservative $/yr (honesty rules, spec §2), and the
effort.

1. **F1 Match:** open their benefits portal. Contribution %, exact match formula, salary,
   vesting.
2. **F2 Idle cash:** balances and current rates. Compare with the current 3-month T-bill
   yield; note the date and the source.
3. **F3 Debt:** balances, APRs, minimums. Run the WellStack debt planner.
4. **F4 Saver's Credit:** income, filing status, contributions (current-year IRS figures).
5. **F5 HSA:** plan type, employer HSA contribution.
6. **F6 Subscriptions:** go through last month's statement together.
7. **F7 Unclaimed property:** search the official state database together.
8. **F8 Earning power:** occupation and metro, compared with the BLS median. Shown only, not
   counted.

End with their top three actions, in their own words. Ask which they will do this week.

## 30-day follow-up (message + 10-minute call)

- Which actions did they take? Record **captured $/yr** for each, confirmed by the participant.
- "Would you pay $79/yr for this to keep happening?" yes / no / price named.
- What was confusing or felt like a sales pitch?

## Results

Use [concierge-audit-tracker.csv](concierge-audit-tracker.csv), one row per participant per
opportunity.

| Measure | Go bar |
|---|---|
| Median **identified** $/yr per participant | ≥ $300 (aim for ≥ 4× the fee) |
| Share capturing at least one item within 30 days | ≥ 50% |
| Median **captured** $/yr | report it; this sets the honest marketing number |
| Would pay $79/yr (yes) | ≥ 30% of participants |
| Which opportunity carries the total | decides the order of PRODUCT_SPEC Phase 1 |

If the median is under $300: stop and reconsider the target user (D2) or the whole proposition
before writing code.

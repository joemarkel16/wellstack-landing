# Blinded case review for a CFP® professional

25 synthetic households. Each is designed to test one rule or edge of the engine. The rule
being tested is **not** shown to you. Case numbers were shuffled with a fixed seed.

## Steps

1. Open **[PART_A_inputs.md](PART_A_inputs.md)** only. For each case, write down the first three
   actions you'd recommend, in order, with monthly dollar amounts where relevant. Put them in
   column 2 of [grading.csv](grading.csv). Allow about 3 minutes per case.
2. Then open **[PART_B_engine_output.md](PART_B_engine_output.md)** and fill in the rest of
   each row:
   - `engine_top3_matches_yours`: **Y** / **partly** / **N**
   - `any_engine_step_wrong`: **Y/N**. "Wrong" means you'd advise a client against it, not
     just that you'd word it differently.
   - `which_step_and_why`
   - `severity`:
     - **none**
     - **minor**: wording or order
     - **material**: a client following it would be noticeably worse off
     - **harmful**: a client following it could be seriously hurt
   - `missing_step`: something you'd add that the engine left out
   - `wording_concerns`: anything that reads like a promise, a securities recommendation, or
     is likely to be misunderstood
3. Optional: a paragraph on the rules you'd change. The rules and their sources are in
   [ADVICE_EVIDENCE.md](../../ADVICE_EVIDENCE.md). Please read it only *after* grading.

## Facts about the engine you may need

- Amounts are monthly unless marked yearly. "Match up to N%" means 100% match on contributions
  up to N% of salary.
- "Allocated" is what the engine assigns from this month's surplus, in priority order.
  "Needed" is the full amount the step needs.
- Retirement odds come from historical US returns 1928–2025 (Damodaran), using the stock
  share the user entered. The engine never recommends an allocation.
- The engine doesn't model taxes, insurance, estate planning, Social Security timing or
  specific investments. If your top three include one of these, record it under `missing_step`.

## For the coordinator

[ANSWER_KEY_for_coordinator.csv](ANSWER_KEY_for_coordinator.csv) maps each case to what it
tests. Keep it from the reviewer until grading is done. The cases are regenerated from the live
engine by `npx tsx scripts/gen-cfp-cases.ts`. Regenerate before sending if the engine changes,
and send the commit hash with the packet.

**What has already happened.** Generating this set exposed three engine errors, which are now
fixed and covered by regression tests (`advisor.test.ts`, "persona-case regressions"):
- A debt the user could clear was called unpayable ("contact the lender about hardship").
- A $56,751/mo savings target was printed for a 63-year-old.
- A retiree got no retirement assessment at all.

Those three cases are left in the set so the reviewer can confirm the fixes. Their IDs are in the answer key, not here, to keep the set blind.

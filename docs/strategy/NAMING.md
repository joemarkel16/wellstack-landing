# Naming (draft for founder review)

"WellStack" was taken from the repository name `wellstack-landing` when the first build was
made. It describes a net-worth dashboard ("stack" of accounts), which is the idea we moved
away from. It's a working title only.

## What the name has to do

1. **Say the promise:** money that's yours and unclaimed; getting it back; the app paying for itself.
2. **Sound like 22–28-year-olds talk**, not a bank and not a wellness app.
3. **Make the year-end receipt shareable:** "<Name> found me $1,840 this year."
4. **Clear the guardrails** (GUARDRAILS G-20): no "bank", "adviser/advisor",
   "planner", "wealth", "invest", "leverage" or "guaranteed".
5. **Be available:** trademark in software and financial-services classes, a domain, social
   handles. **None of the candidates below has been checked.** Several are common words
   and likely in use somewhere.

## Shortlist

| Name | Line | Why it fits | Risks |
|---|---|---|---|
| **Dibs** | "Call dibs on your money." | Claiming what's yours, said the way young people say it. Short and playful, works as a verb ("I dibs'd $900 of match") | Common word; trademark crowding likely; may read as unserious for a money product |
| **Owed** | "Get what you're owed." | Says exactly what it does: match, interest, credits that are already owed to you. Taps a generation's sense of being shortchanged, and makes us their side | Slightly confrontational; "owed" also suggests debt. Test that |
| **Haul** | "Your money haul." | Shopping-haul culture flipped: the receipt becomes "my 2027 haul". Built for sharing | Associated with spending, the opposite of the goal |
| **Netted** | "See what you netted." | Net worth + money captured. Works in finance and in everyday speech | Less emotional; "net" names are crowded |
| **Recoup** | "Recoup what you're missing." | The literal meaning of the product | Sounds like recovering losses (gambling, insurance), not gains |
| **Pocketed** | "Pocketed $1,840 this year." | Natural in the receipt sentence; implies money kept | Long; "pocket" names are crowded |

**Left out on purpose:**
- "Found" and "Glean": established companies with those names exist.
- Anything with stack, wealth, bank, advisor, plan, grow or mint.

## Recommendation

Test **Owed** and **Dibs** (one serious, one playful) in the Phase 0 interviews and the
landing-page pricing test:

- Same page, two names. Measure the pre-order rate and the click rate from a social post.
- In interviews, after the pitch, ask: "What do you think an app called ___ does?" A name
  works if most people describe the product without help.
- Then run a trademark search (USPTO, classes 9, 36 and 42) and check domains and handles
  before committing.

The repo and code keep "WellStack" until a name is chosen. Renaming is mechanical (copy,
title, storage-key prefixes `wellstack.*`, HKDF labels `wellstack/v2/*`). **Note:** HKDF
labels and storage keys are part of the protocol. Change them *before* any real users exist,
or keep them as internal identifiers forever.

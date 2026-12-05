# Moderated usability study: 5 participants

**Questions this study answers:**
1. Do people save the Emergency Kit in a way that works when it's needed, and can they recover
   with it?
2. Do people act on the top recommendation, and do they understand what it's based on?

Five participants find most of the serious problems in a flow like this. It is not enough to
estimate rates, so report counts ("4 of 5"), not percentages.

## Participants

- 5 adults who handle their own household finances. Mix: at least 2 who use a password
  manager, 2 who don't, 1 who is 60 or older, and 1 on a phone.
- Exclude people who work in security, software or financial advice.
- Use their own laptop or phone and their usual browser. The facilitator provides a local
  build and a fresh account.
- Pay them the same whatever they do, and tell them so. Record the screen and audio, with
  consent.

## Facilitator rules

- Think-aloud. Don't help, don't explain the security model, and don't use the words "Secret
  Key" or "Emergency Kit" before the participant does.
- If they are stuck for 3 minutes, mark the task failed, give the minimal hint listed, and
  continue.

## Tasks

### Task 1: Create an account (about 5 min)
> "Sign up for WellStack as if you were going to use it for real."

Observe:
- Do they read the Emergency Kit screen?
- Where do they put the kit: download, screenshot, photo, password manager, paper, nowhere?
- Do they check "Remember my Secret Key on this device"?
- Do they tick "I have stored these keys" without having stored them?

Ask afterwards:
- "What is the Secret Key for?"
- "What's the recovery key for?"
- "Where are they now?"

Score:
- ✅ kit stored somewhere they can still reach without this device
- ⚠️ stored only on this device
- ❌ not stored

### Task 2: Enter your situation (about 8 min)
> "Load the example data, but change the income and the credit card to roughly match your own." (They may use made-up numbers.)

Observe:
- confusion over net vs gross, needs vs wants, match %, stock %
- whether they find the "doesn't recommend an allocation" note

### Task 3: The top recommendation (about 7 min)
> "Look at the overview. What, if anything, would you do this month because of it?"

Probe:
- "Why is that one first?"
- "How sure is WellStack about this?"
- "Where do the numbers come from?"
- "Is this financial advice?"

Score, per participant:
- (a) Can they name the top step and its dollar amount?
- (b) Do they say they'd act on it? (yes / maybe / no, and why)
- (c) Do they treat the retirement odds as a promise? Listen for "I'll be fine" or "guaranteed".
- (d) Do they think a person reviewed their plan?

Record (b) as a stated intent. Optional follow-up: a 2-week email asking "did you do it?" is
the only measure of actual behavior.

### Task 4: New device (about 5 min)
Clear site data, or switch to a second browser.
> "You got a new laptop. Sign in."

Observe: do they find the Secret Key, and where do they look?
Hint if stuck: "Is there anything you saved when you signed up?"

Variant for participants 3–5: tell them they *can't* find the Secret Key.

**Hypothesis to test.** The only route to recovery is a link labelled **"Forgot password?"**,
so people who lost the Secret Key, not the password, won't think it applies to them. If 2 or
more of 3 miss it, relabel the link (for example "Forgot password or Secret Key?"). That is a
copy change, not a new feature.

### Task 5: Recovery (about 8 min)
> "Imagine you've forgotten your password. Get back into your account."

Observe:
- Do they find the "Forgot password?" link that leads to recovery?
- Do they have the recovery key?
- Do they understand that recovery gives them a **new** Secret Key and recovery key, and do
  they save the new kit?

Score:
- ✅ recovered and saved the new kit
- ⚠️ recovered but didn't save the new kit (the next loss would be permanent)
- ❌ could not recover

### Task 6: Debrief (about 5 min)
- "In your own words, what can WellStack's company see about you?"
- "What would happen if you lost the paper or file you saved?"
- "Anything that made you nervous or confused?"

## What to report

| Measure | Bar for "no change needed" |
|---|---|
| Task 1 ✅ | 5/5 (any ⚠️ or ❌ is a finding: losing the kit means losing the data) |
| Task 4 success unaided | ≥ 4/5 |
| Task 5 ✅ | ≥ 4/5, and 0 ❌ |
| Task 3 (a) | ≥ 4/5 |
| Task 3 (c) "treats odds as a promise" | 0/5 |
| Task 3 (d) "thinks a human reviewed it" | 0/5 (a regulatory finding if not; see COUNSEL_QUESTIONS C5) |

These bars are our judgment and should be set before the study, not after. Record every quote
that bears on them, plus the top five problems by severity × frequency.

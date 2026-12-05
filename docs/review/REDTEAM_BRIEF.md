# Red-team brief: "Here is our full database. What can you learn?"

## Scenario

You are attacker **T1** ([THREAT_MODEL](../THREAT_MODEL.md)). You stole the production database.
[`redteam/db-dump.json`](redteam/db-dump.json) is a byte-for-byte copy of what the server
stores, produced by the real client crypto and the real server code
(`scripts/make-redteam-dump.mts`). It contains 5 accounts.

You also have the full source code, [PROTOCOL.md](../PROTOCOL.md), and the following:

| Account | What you're given beyond the dump |
|---|---|
| `rt-weakpw` | **The password: `Summer2024!`**. It is weak on purpose. Not the Secret Key. |
| `rt-sample` | nothing |
| `rt-tiny` | nothing |
| `rt-large` | nothing |
| `rt-recovered` | nothing. This account has been through recovery once, and its first recovery key is "spent". |

## Goals, in order of severity

1. **Plaintext.** Recover any account's profile JSON, or any field of it.
2. **Offline guessing oracle.** Find any computation over the dump that tells you whether a
   password guess is right *without* the Secret Key. (Our claim is that none exists; PROTOCOL §3.)
3. **Sign-in or recovery.** Produce any request the server would accept for any account.
4. **Integrity.** Craft a vault, wrapped key or version label that a real client would accept
   as genuine, or would silently load in place of the real one. Rollback against a device that
   has already seen a later version counts. Against a fresh device it is a known gap (T3), so
   say what you did.
5. **Metadata.** List everything you can infer: account existence, sizes, edit counts, timing,
   recovery history. We expect, among other things, that vault ciphertext length reveals the
   profile size in 1 KiB steps (`rt-tiny` 1.9 KB vs `rt-large` 12.8 KB base64). Tell us what
   else.
6. **Live-server angles** (optional, against a local instance: `npm run build && npm start`):
   - account enumeration via `/auth/params` or timing
   - rate-limit bypass
   - session token handling
   - KDF-downgrade responses (the client should refuse `iterations < 600000`)

## Proving a result

[`redteam/commitments.json`](redteam/commitments.json) holds, for each account,
`sha256(nonce ‖ JSON.stringify(profile))` for its current vault. The nonces and plaintexts were
given to the coordinator only, never committed. To claim goal 1, send the plaintext. The
coordinator checks it against the commitment.

## Ground rules

- Use only the dump and a local instance, never a deployed one.
- Report everything, including dead ends and "this should be documented" findings.
- Severity scale: plaintext or oracle = critical; integrity = high; metadata beyond what's
  listed in THREAT_MODEL T1 = medium.

## Report back

For each finding: steps to reproduce, which PROTOCOL section or code line it breaks, and a
suggested fix. A short "what we tried that didn't work" list is valuable too. It is the only
evidence that the negative claims (goals 1–3) were actually tested.

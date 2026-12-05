# Security audit packet

For an independent cryptography and application-security reviewer. **WellStack makes no claim
that this design or code is correct.** This packet is meant to make a review cheap.

## 1. What to read, in order

1. [THREAT_MODEL.md](../THREAT_MODEL.md): attackers, what each gets today, and the status of each.
2. [PROTOCOL.md](../PROTOCOL.md): the spec. Section 9 covers the options weighed and rejected.
3. Code, about 700 lines that matter:
   - `client/src/crypto/vault.ts`: all client crypto
   - `client/src/state/session.tsx`: register, login, recover, KDF upgrade, rollback check, autosave
   - `client/src/state/device.ts`: what is stored on the device
   - `server/src/app.ts`, `server/src/security.ts`, `server/src/sessions.ts`: API, verifier
     hashing, decoys, rate limits, sessions, CSP
   - `client/vite.config.ts`: the SRI plugin
4. [REDTEAM_BRIEF.md](REDTEAM_BRIEF.md) and `redteam/db-dump.json`: a hands-on version of T1.

## 2. How to run everything

```bash
npm ci
npm test                   # server (13, incl. RFC 7914 scrypt vectors) and client (55: vectors, properties, differential)
npm run typecheck
npm run build
node scripts/e2e.cjs       # real-browser end-to-end (Playwright + Chromium)
pip install cryptography_vectors numpy-financial
python3 scripts/gen-fixtures.py <site-packages>/cryptography_vectors rfc7914.txt   # regenerates the vectors
```

## 3. Evidence already in the repository

| Claim | Evidence | Strength |
|---|---|---|
| HKDF, PBKDF2-SHA256, AES-256-GCM are used correctly | RFC 5869 App. A; RFC 7914 §11; RFC 6070; NIST CAVP GCM encrypt (525) and decrypt (525, incl. 264 must-fail) | Strong for the primitives; says nothing about composition |
| Both password and Secret Key are needed | `vault.test.ts` | Unit level |
| Any single-bit change to a vault blob is rejected | fast-check property | Unit level |
| The vault version is bound to the ciphertext | unit test + e2e relabel attack | Good |
| Rollback is detected on a device that has seen a later version | e2e | Good, with stated limits |
| No plaintext reaches the server | e2e scans the stored database for profile values | One path; review the code for others |
| Client refuses a KDF downgrade | `vault.test.ts` | Unit level |
| Recovery rotates both the Secret Key and the recovery key | e2e | Good |
| SRI hashes match the built files | checked against `openssl dgst -sha384` at build | Point-in-time |

## 4. Where we most want scrutiny

1. **2SKD composition** (PROTOCOL §3). Is `HKDF-Extract(salt, P ‖ SK)` sound as a combiner?
   1Password XORs two separately derived values instead. Is there any reason to prefer that?
2. **The recovery path** (§4, §7.3). The zero salt, the RK not being bound to the username, and
   the 10-minute recovery-scoped session.
3. **Rollback and fork** (§6). Is the high-water mark the right tradeoff, and what would a
   minimal signed version log look like?
4. **Session and token handling.** Bearer tokens kept in memory; the CSRF reasoning.
5. **What the threat model accepted.** Are any of the "accepted" items wrong to accept?
   T2 and T6 are the obvious candidates.
6. **Code-trust plan** (THREAT_MODEL T2). Is the ordering right?

## 5. Known open items (no need to report these)

- No WebAuthn or TOTP (T6).
- PBKDF2, not Argon2id (T1+T5).
- No signed releases or transparency log (T2).
- KDF cost has not been measured on a real low-end phone (PROTOCOL §10).
- In-memory sessions and rate limits on a single node.
- The JSON-file store.

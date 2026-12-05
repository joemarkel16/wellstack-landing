# Deepening report

Brief: take WellStack deeper, not bigger. **Add no features or screens.** Change only what the
evidence requires. Prepare materials for outside reviewers rather than claiming correctness.

No new screens or features were added. The only new UI elements are inputs and messages
required by the protocol change:
- a Secret Key field, the "remember on this device" checkbox and an override link
- the Emergency Kit panel, replacing the recovery-key panel
- a Secret Key card in the existing Security Center
- two retirement inputs (stock share, plan-to age), replacing expected return and inflation
  now that returns come from data

## 1. What changed, and the evidence that required it

### Security protocol (v1 → v2)

| Change | Evidence | Verified by |
|---|---|---|
| **Secret Key mixed into key derivation (2SKD)** | v1: a database thief (T1) could test password guesses offline against `wrappedDek` at PBKDF2-600k cost. That is the LastPass 2022 failure mode. 1Password white paper §4.1.3 | Unit tests that both secrets are needed. Red-team dump (an account with a disclosed weak password that still shouldn't be crackable) |
| Vault version bound into GCM AAD; per-device high-water mark | v1: a server could serve an old or relabelled vault and the client would load it (T3) | e2e: rollback and relabel attacks both rejected |
| Client enforces KDF floor and ceiling (600k–10M iterations, salt ≥ 16 B) | Found while writing the threat model: v1 trusted `/auth/params` blindly (T2 downgrade) | Unit test |
| KDF auto-upgrade at sign-in | LastPass 2022 notice: old accounts kept old settings | Code review; not e2e-tested (no account below the current default exists) |
| Recovery rotates Secret Key *and* recovery key | Recovery assumes the device is lost and the used kit is exposed | e2e |
| SRI `sha384` on built assets | Code-trust plan step 0 (T2, partial) | Hashes checked against `openssl dgst -sha384` |
| Protocol constants, vectors | — | RFC 5869, RFC 6070, RFC 7914 §11/§12, NIST CAVP GCM (1,050 cases incl. 264 must-fail) |

Considered and **not** adopted: OPAQUE and Argon2id (reasons in PROTOCOL §9).

### Advice engine

| Change | Evidence |
|---|---|
| Retirement: single fixed-return projection → **historical + block-bootstrap simulation** on Damodaran 1928–2025 data, reported as a success probability; the solver finds the saving that reaches 85% | A fixed return can't show sequence-of-returns risk. Bengen's method is per-start-year testing. Our reproduction found the 4% rule *tighter* than Bengen reported (fails for some mid-1960s retirees), which is pinned as a test |
| Removed "expected return" and "inflation" inputs; added user-entered stock share (no recommendation) | Returns now come from data. An allocation recommendation would be "specific investment advice" (IA-1092) |
| Recommendation amounts now never exceed the surplus ("allocated" vs "needed") | The old engine showed each step's full need as a monthly amount, so its steps could add up to more than the surplus. A property test now enforces the limit |
| **Three wrong outputs fixed**, found by the CFP® persona set: debt wrongly called unpayable (C03); a $56,751/mo savings target (C12); retirees got no retirement assessment (C16) | Persona cases, now regression tests |
| Every rule tagged [R1]–[R8] and documented as sourced, arithmetic, or **judgment call** | ADVICE_EVIDENCE.md |
| Math checked to the cent against numpy-financial (450 cases); property tests for payoff, TVM and allocation invariants | `finance.diff.test.ts`, `properties.test.ts` |

### Product copy

- Ten phrases rewritten (REGULATORY_MEMO §3.1). Two were **false as written**:
  - "servers store ciphertext and nothing else" (metadata is stored)
  - the in-app "not individualized" disclaimer (the output is individualized)
- Landing copy that described v1, or the retired 4%-target method, was corrected.
- The Emergency Kit now says the recovery key also covers a lost Secret Key.

## 2. Deliverables

| # | Asked for | Where |
|---|---|---|
| 1 | Threat model with data-flow diagram, six attackers, status, citations | [THREAT_MODEL.md](THREAT_MODEL.md) (seven attackers: rollback is separated from the malicious operator) |
| 2 | Protocol changes, spec, RFC/NIST vectors, KDF benchmark | [PROTOCOL.md](PROTOCOL.md), `client/src/crypto/vectors.test.ts`, `scripts/kdf-bench.cjs` |
| 3 | Evidence-backed engine, Monte Carlo and backtests, property and differential tests | [ADVICE_EVIDENCE.md](ADVICE_EVIDENCE.md), `client/src/engine/simulation.ts`, tests |
| 4 | Regulatory memo, every phrase classified, wrong-side phrases rewritten | [REGULATORY_MEMO.md](REGULATORY_MEMO.md), [review/copy-inventory.csv](review/copy-inventory.csv) (371 phrases) |
| 5a | Audit packet and red-team brief with a database dump | [review/AUDIT_PACKET.md](review/AUDIT_PACKET.md), [review/REDTEAM_BRIEF.md](review/REDTEAM_BRIEF.md), `review/redteam/` |
| 5b | 25 blinded persona cases for a CFP® | [review/cfp-cases/](review/cfp-cases) |
| 5c | Questions for counsel | [review/COUNSEL_QUESTIONS.md](review/COUNSEL_QUESTIONS.md) |
| 5d | 5-person usability script | [review/USABILITY_SCRIPT.md](review/USABILITY_SCRIPT.md) |

All generated materials can be regenerated:
- `scripts/gen-cfp-cases.ts`
- `scripts/extract-copy.ts`
- `scripts/make-redteam-dump.mts`
- `scripts/gen-fixtures.py`
- `scripts/extract-returns.py`

## 3. Test status at this commit

- Server: 13 tests (API + RFC 7914 scrypt vectors). Client: 55 tests (vectors, vault
  properties, finance differential, engine properties, simulation, advisor). Typecheck clean.
  Build clean.
- `scripts/e2e.cjs` in Chromium, all checks passing:
  - no plaintext on server; only the Secret Key and high-water mark on the device
  - Secret Key required on a new device; wrong Secret Key rejected
  - rollback and relabel rejected
  - recovery rotates both keys
  - a stale Secret Key gives a useful message, and the override link accepts the new one
  - no page errors

## 4. Still unverified until outside reviewers respond

| What | Who | Why it matters |
|---|---|---|
| The protocol composition (2SKD via HKDF, recovery path, rollback design) and the code | Independent cryptography / AppSec audit (AUDIT_PACKET) | Every security claim in the copy depends on it. Vectors prove the primitives, not the composition |
| That the database dump yields no plaintext and no offline-guessing oracle | Red team (REDTEAM_BRIEF) | Tests the central claim from the attacker's side |
| Whether the engine's recommendations are right for real households, and the judgment calls R1, R2, R4, R6 (85%), R8 | CFP® grading of the 25 cases | Nobody qualified has checked the advice yet |
| Investment-adviser status, Safeguards Rule scope, whether the Secret Key counts as MFA, the 11 COUNSEL phrases | Counsel (C1–C10) | Determines whether the product can ship as is, and with what wording |
| Whether users keep the Emergency Kit, can recover, and read the odds as a promise | 5-person usability study | Losing the kit means losing the data. The "Forgot password?" label may hide recovery from people who lost the Secret Key |
| PBKDF2 cost on a real low-end phone | Time `crypto.subtle.deriveBits` (PBKDF2-SHA256, 600k) on a physical budget Android device | CPU throttling doesn't apply to WebCrypto, so the 600k choice is provisional |
| Why our 4% reproduction differs from Bengen 1994 | Analyst with Bengen's data (intermediate Treasuries) | Our bond series is a likely cause, not a confirmed one |
| Sources cited but not retrieved: Bengen 1994, Trinity 1998, Gal & McShane 2012, Warren & Tyagi 2005, *Lowe v. SEC*, state statutes, the LastPass legacy-iteration claim | Reviewer or counsel | Marked "not retrieved" wherever cited |
| Excel PMT/FV/NPER | Anyone with Excel | Differential tests used numpy-financial only |

## 5. Recommended next steps, depending on review outcomes

1. **WebAuthn**: a phishing-resistant second factor, possibly via PRF in place of the typed SK.
   Do this first if counsel says the SK isn't MFA (C6), or if usability shows people type the SK
   into anything that asks.
2. Signed, reproducible releases (THREAT_MODEL T2, steps 1–2).
3. Argon2id, once a reviewed WASM build is chosen.
4. Engine changes as directed by CFP® grading. Copy changes as directed by counsel.

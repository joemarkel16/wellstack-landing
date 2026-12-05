# WellStack protocol v2 — specification

Status: **implemented, not externally reviewed.** This document is written to be reviewed
against the code (`client/src/crypto/vault.ts`, `client/src/state/session.tsx`,
`client/src/state/device.ts`, `server/src/app.ts`, `server/src/security.ts`). Where they
disagree, that is a bug; please report it.

Why each change from v1 was made is in [THREAT_MODEL.md](THREAT_MODEL.md). The options weighed
and rejected are in §9 below.

## 1. Notation and primitives

| Symbol | Meaning |
|---|---|
| `‖` | byte concatenation |
| `NFKC(s)` | Unicode NFKC normalization, then UTF-8 encoding |
| `PBKDF2(p, s, c)` | PBKDF2-HMAC-SHA256, 32-byte output ([SP 800-132](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-132.pdf) §5.3) |
| `HKDF(ikm, salt, info, L)` | HKDF-SHA256, Extract then Expand ([RFC 5869](https://www.rfc-editor.org/rfc/rfc5869) §2.2–2.3) |
| `GCM-Enc(k, iv, aad, m)` | AES-256-GCM, 96-bit IV, 128-bit tag ([SP 800-38D](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf) §7.1) |
| `B32` | Crockford base32 (alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`; on input `O→0`, `I,L→1`, separators ignored) |

All primitives are WebCrypto (`crypto.subtle`). No third-party crypto code ships to the browser.

## 2. Secrets

| Secret | Size | Generated | Lives | Server sees |
|---|---|---|---|---|
| Password | user-chosen | user | user's memory | never |
| **Secret Key (SK)** | 160 bits | client CSPRNG at sign-up and at every recovery | device `localStorage` (`wellstack.sk.<user>`) if the user checks "remember", and in the Emergency Kit | never |
| Recovery key (RK) | 160 bits | client CSPRNG at sign-up, recovery, rotation | Emergency Kit only | never |
| DEK | 256 bits | client CSPRNG at sign-up; never rotated in v2 | wrapped on server; non-extractable `CryptoKey` in memory while unlocked | only wrapped |

Formats: `SK = "S1-" ‖ group4(B32(20 random bytes))` (8 groups of 4, 32 characters).
`RK = group4(B32(20 random bytes))`. 20 bytes encode to exactly 32 base32 characters.

## 3. Account KDF ("two-secret key derivation")

Server-held, per account: `kdf = { alg: "PBKDF2-SHA256+SK", iterations: c, salt: s }`,
`s` = 16 random bytes (SP 800-132 §5.1: ≥128 random bits).

```
P     = PBKDF2(NFKC(password), s, c)                       32 bytes
IKM   = P ‖ B32⁻¹(SK)                                      52 bytes
root  = HKDF-Extract(salt = s, IKM)
authV = HKDF-Expand(root, "wellstack/v2/auth", 32)         → sent to server
KEK   = HKDF-Expand(root, "wellstack/v2/kek",  32)         → AES-GCM key, non-extractable
```

Then `P` and `IKM` are zeroed. (Best effort: JS gives no guarantee about copies.)

**Client-side bounds (new).** The client refuses to derive if `alg ≠ "PBKDF2-SHA256+SK"`,
`c < 600 000`, `c > 10 000 000`, or `|s| < 16`. Without this, a malicious server could reply to
`/auth/params` with `c = 1` and weaken the stretching.

Rationale:

- Separate `info` labels give independent keys from one root (RFC 5869 §3.2). So the verifier
  the server holds tells it nothing about the KEK.
- The SK is mixed in *after* stretching. Stretching a 160-bit random value adds nothing, and
  doing it this way lets the iteration count be raised without touching SK handling. This is
  the same structure as 1Password's 2SKD ([white paper](https://1passwordstatic.com/files/security/1password-white-paper.pdf)
  §3, §4.1.3), with HKDF in place of their XOR-of-two-HKDFs combination.
- Because every password-derived value also depends on 160 bits the server never sees, nothing
  in the database lets anyone check a password guess offline (see THREAT_MODEL T1).

## 4. Recovery-key derivation

```
RKb   = B32⁻¹(RK)                                          20 bytes
root' = HKDF-Extract(salt = 0³², RKb)
rV    = HKDF-Expand(root', "wellstack/v2/recovery/auth", 32)
rKEK  = HKDF-Expand(root', "wellstack/v2/recovery/kek",  32)
```

There is no stretching, because the input already has 160 bits of entropy. A zero salt is
allowed when the IKM is uniformly random (RFC 5869 §3.1). The recovery KEK is not bound to the
username. That is acceptable because RKs are never reused across accounts. A shared RK would
let one account's recovery blob be tried against another, but only by someone who already
holds the RK.

## 5. Key wrapping and vault encryption

```
wrappedDek          = GCM-Enc(KEK,  iv←96 random bits, aad = "wellstack/v2/dek", raw(DEK))
recovery.wrappedDek = GCM-Enc(rKEK, iv←96 random bits, aad = "wellstack/v2/dek", raw(DEK))
vault(n)            = GCM-Enc(DEK,  iv←96 random bits, aad = "wellstack/v2/vault|" ‖ n,
                              pad₁₀₂₄(JSON(profile)))
```

- Encoded as `base64(JSON{ v:1, iv, ct })`.
- `pad₁₀₂₄` appends spaces up to the next multiple of 1024 bytes. The ciphertext length
  reveals the profile size only in 1 KiB steps.
- **Version binding (new).** `n` is the vault version the server will store, the client's
  current version + 1. Decryption uses the version the server says it is returning.
  - Relabel attack: if the server serves blob `n` under label `m ≠ n`, the GCM tag check fails.
  - Rollback: the server could still return an old pair (`n−k`, blob `n−k`) that is
    internally consistent. That is caught by §6.
- **IV and invocation limits.** Random IVs per SP 800-38D §8.2.2. §8.3 caps a key at 2³²
  invocations with random IVs. A DEK encrypts once per autosave (debounced). Reaching 2³²
  would take more than 10⁵ years at one save per second. Accepted; see THREAT_MODEL.

## 6. Rollback detection (new)

For each username the device stores a high-water mark `hw` (`wellstack.hw.<user>`), the highest
vault version it has decrypted or written.

- On every vault read (login, recovery, conflict reload), the client rejects `version < hw`
  before decrypting, then sets `hw ← max(hw, version)`.
- After a successful write, the client checks that the server stored exactly `prev + 1`.

What this does not cover: a device that has never seen the account (no `hw`), or a server that
forks different users or devices onto different histories. Fork detection would need a signed,
hash-chained log shared between devices, which is out of scope (THREAT_MODEL T3).

## 7. Flows

### 7.1 Register
1. Client: `kdf ← fresh`, `SK ← new`, derive `(authV, KEK)`. `DEK ← new`.
   `RK ← new`, derive `(rV, rKEK)`. Encrypt the empty profile as vault 1.
2. → `POST /auth/register { username, kdf, authVerifier, wrappedDek, recovery{verifier, wrappedDek}, vault }`.
3. Server stores `scrypt(authV)` and `scrypt(rV)` (N=2¹⁵, r=8, p=1, 16-byte salt) plus the
   blobs. It never sees `SK`, `RK`, `KEK` or `DEK`.
4. The client shows the **Emergency Kit** (username, SK, RK) and offers it as a download. It
   stores SK on the device only if the user chose to.

### 7.2 Sign in
1. `POST /auth/params { username }` returns `kdf`. Unknown users get a deterministic decoy
   salt `HMAC(serverSecret, lower(username))[0:16]` and the default `c`, so the response does
   not reveal whether the account exists.
2. SK comes from the device if remembered, otherwise the user types it.
3. `POST /auth/login { username, authVerifier }`. The server does a constant-time scrypt
   compare (with a dummy scrypt for unknown users) and returns `{ token, wrappedDek, vault }`.
4. The client unwraps the DEK and reads the vault (§6).
5. **KDF upgrade (new):** if `c < KDF_ITERATIONS`, the client re-derives with fresh parameters
   and re-wraps the DEK (`PUT /account/credentials`). This addresses the LastPass 2022 lesson
   that old accounts kept their old iteration counts (THREAT_MODEL T1).

### 7.3 Recover (password and/or Secret Key lost)
1. Derive `(rV, rKEK)` from the RK. `POST /auth/recover { username, recoveryVerifier }` returns
   a 10-minute recovery-scoped token and `recovery.wrappedDek`.
2. Unwrap the DEK. Generate a **new SK**, a **new RK** and new `kdf`, re-wrap both, then
   `PUT /account/credentials`. The server revokes all other sessions.
3. Show the new Emergency Kit. The old SK and RK no longer work.

### 7.4 Change password / rotate recovery key
These require a full session plus the current verifier. The DEK is re-wrapped and the vault is
not re-encrypted. SK is unchanged on a password change.

## 8. Server-side handling

- Verifiers are stored as `scrypt(verifier)`, never as received, so a database thief can't
  replay a stored value to sign in.
- scrypt was checked against the RFC 7914 §12 vectors (`server/test/scrypt.test.ts`).
- Rate limits: 20 failures per IP and 8 per account per 15 minutes. Sessions: a 256-bit bearer
  token (the server stores only its SHA-256), 15 minutes idle, 8 hours absolute, and all are
  revoked on any credential change.
- CSP `default-src 'self'` with no inline script or style. `index.html` script and style tags
  carry SRI `sha384` attributes (build-time plugin in `client/vite.config.ts`).

## 9. Options weighed

| Option | Decision | Why |
|---|---|---|
| **Secret Key (2SKD)** | **Adopted** | This is the only change that defeats offline guessing from a database dump for every user, whatever their password strength. Costs: the Emergency Kit has to be kept, and a new device needs the SK. |
| **OPAQUE** ([RFC 9807](https://www.rfc-editor.org/rfc/rfc9807)) | Deferred | OPAQUE stops the server ever learning a password-equivalent and resists precomputation (RFC 9807 §1, §10.2). With 2SKD the server's verifier is already useless for guessing, so OPAQUE's remaining gain here is small, and its §10.8 says stretching is still needed. No audited, maintained browser implementation was verified for this review. Revisit if 2SKD is ever dropped. |
| **Argon2id** ([RFC 9106](https://www.rfc-editor.org/rfc/rfc9106)) | Deferred | RFC 9106 §4 recommends memory-hard parameters (e.g. 2 GiB, or 64 MiB on constrained devices), and Bitwarden now defaults new accounts to Argon2id (6 iterations, 32 MiB). It would need a WASM build, which means CSP `'wasm-unsafe-eval'` and audited third-party code in the trust base. With 2SKD the KDF cost matters only to an attacker who already has *both* the device's SK and the database (THREAT_MODEL T1+T5). Adopt when a reviewed WASM build is chosen. |
| **SRI + code-trust plan** | SRI adopted; the rest is planned | SRI stops a tampered CDN or static host from swapping scripts. It does **not** stop a compromised origin, which can rewrite `index.html` itself. The remaining plan is in THREAT_MODEL T2. |
| GCM-SIV / XChaCha20 | Rejected | Random 96-bit IVs are well inside SP 800-38D §8.3 limits for one user's save rate. WebCrypto has neither. |

## 10. Cost settings (benchmark)

`scripts/kdf-bench.cjs` runs in headless Chromium with CDP CPU throttling:

| Profile | PBKDF2-SHA256 600k (WebCrypto) | Same in pure JS (for scale) |
|---|---|---|
| 1× (container CPU) | 78 ms | 160 ms |
| 4× throttle | 95 ms | 665 ms |
| 6× throttle ("low-end phone") | 80 ms | 1005 ms |

**Throttling doesn't apply to WebCrypto.** Chromium runs `subtle.deriveBits` in native code off
the throttled JS thread, so this harness **cannot** emulate a low-end phone for the actual KDF.

- The JS column shows that throttling itself works.
- The decision to keep 600 000 iterations is therefore **provisional** until a real-device
  measurement exists (open item in DEEPENING_REPORT).
- Target: ≤ 1 s on a ~2019 budget Android phone.
- OWASP's current figure for PBKDF2-HMAC-SHA256 is 600 000. That is a secondary source; it was
  not retrieved for this review.

## 11. Test evidence

| What | Source of truth | Test |
|---|---|---|
| HKDF-SHA256 | RFC 5869 Appendix A (cases 1–3) | `client/src/crypto/vectors.test.ts` |
| PBKDF2-HMAC-SHA1 (harness check) | RFC 6070 | same |
| PBKDF2-HMAC-SHA256 | RFC 7914 §11 + Python `hashlib` differential | same |
| AES-256-GCM encrypt / decrypt (incl. 264 must-FAIL cases) | NIST CAVP `gcmEncryptExtIV256`, `gcmDecrypt256`, 96-bit IVs | same |
| scrypt (server) | RFC 7914 §12 | `server/test/scrypt.test.ts` |
| 2SKD needs both secrets; version binding; any single bit flip is rejected (fast-check); KDF floor | properties | `client/src/crypto/vault.test.ts` |
| End to end: no plaintext on server, rollback and relabel detection, recovery rotation | browser run | `scripts/` e2e (see AUDIT_PACKET) |

Vector files come from the PyPI `cryptography_vectors` package and the RFC texts, via
`scripts/gen-fixtures.py`. That script cross-checks each parsed vector against Python's
`hashlib` and `cryptography` before writing the JSON.
| Sealed sync: server seals, device opens; wrong context, tamper and wrong recipient all rejected | cross-implementation | `client/src/crypto/seal.test.ts` (opens `server/src/seal.ts` output) |
| Link flow: no plaintext or raw provider token at rest; blob bound to user, link and message; rate limit; reconnect; unlink | API | `server/test/link.test.ts` |

## 12. Account linking: sealed sync (new)

Read-only aggregation of bank, card, loan, workplace-plan and brokerage balances. The server
must fetch without the user present, so it holds the provider access token. It must never hold
the data it fetches in readable form.

**Sealing key.** On first link the device makes a P-256 key pair. The public point (raw,
65 bytes) goes to the server. The private key is exported as PKCS#8 and encrypted under the vault
DEK: `AES-256-GCM(DEK, iv, pkcs8, aad = "owed/v1/sealkey")`. The server stores the wrapped key for
the user's other devices but can't unwrap it. Replacing the key deletes anything sealed to the
old one.

**Seal (server), once per fetch:**

```
eph   = new P-256 key pair                         (discarded after use)
z     = ECDH(eph.private, recipient.public)
k     = HKDF-SHA256(ikm = z, salt = eph.pub ‖ recipient.pub, info = "owed/v1/seal")
ct    = AES-256-GCM(k, iv = 96 random bits, pt = JSON(SyncPayload),
                    aad = "owed/v1/seal|" ‖ userId ‖ "|" ‖ linkId ‖ "|" ‖ sealedId)
store { id: sealedId, linkId, blob: { v: 1, epk, iv, ct } }
```

The AAD binds each blob to one user, one link and one message. A server that moves a blob to
another user or link, or replays it under another id, produces a blob that fails to open. The
payload is JSON in memory only and is never logged.

**Open (device):** the mirror. The merged result goes into the vault, which is encrypted as
before (§5). The device then deletes the blob (`DELETE /sync/:id`). At most three unopened blobs
are kept per link.

**Access tokens at rest:** `AES-256-GCM(LINK_TOKEN_KEY, iv, token, aad = userId ‖ "|" ‖ linkId)`.
The key comes from the environment (a KMS in production) and is required when
`NODE_ENV=production`. This is server-side encryption, not end-to-end; THREAT_MODEL T8 says what
that does and doesn't protect.

**Provider.** Behind one interface (`server/src/aggregator.ts`). The shipped provider is a
deterministic sandbox with fixture institutions. A real provider needs a contract, its
security review, and the concierge audit gate in PRODUCT_SPEC before it's switched on.

### Transactions (opt-in)

`PUT /api/link/:id/transactions {enabled}` stores the user's choice on the link. When it is on,
the provider fetch includes up to 1,500 transactions from the last 120 days in the same sealed
payload (`transactions`, `transactionWindowDays`). Turning it on fetches at once unless the
choice changed within the sync interval. Turning it off deletes this link's uncollected sealed
blobs.

The device validates each transaction (ISO date, finite amount, bounded name) and reduces them
to `recurring` and `fees`. The transactions themselves are never written to the vault
(`client/src/engine/spending.ts`; tests in `spending.test.ts`, server tests in
`server/test/link.test.ts`).

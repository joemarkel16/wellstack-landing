# WellStack threat model

Scope: protocol v2 as implemented on this branch (spec: [PROTOCOL.md](PROTOCOL.md)).
Method: data-flow diagram → assets → one attacker at a time. For each attacker: what they get
**today**, then a status:

- **Fixed:** the attack no longer works.
- **Mitigated:** the attack is harder or narrower, and what's left is stated.
- **Accepted:** a known gap, with the reason.

Nothing here has been externally reviewed. See [review/AUDIT_PACKET.md](review/AUDIT_PACKET.md).

## 1. Data flow

```mermaid
flowchart LR
  subgraph Device["User's device (trust boundary A)"]
    U([User]) -->|password| B[Browser tab<br/>WellStack JS]
    LS[(localStorage<br/>Secret Key · high-water mark)] <--> B
    B -->|"P = PBKDF2(pw)<br/>root = HKDF(P ‖ SK)"| K{{KEK · DEK<br/>in memory}}
    K -->|plan computed locally| B
  end
  Kit[/Emergency Kit<br/>SK + recovery key<br/>paper or password manager/] -.->|new device / recovery| U
  subgraph Origin["WellStack origin (trust boundary B)"]
    S[Express API] --> DB[(JSON store<br/>usernames · KDF params · scrypt(verifiers)<br/>wrapped DEKs · vault ciphertext · timestamps)]
    ST[Static files<br/>index.html + SRI-pinned JS/CSS]
  end
  B <-->|"HTTPS: verifier, wrapped DEK, ciphertext"| S
  ST -->|"JS that runs in the tab<br/>(the trust root, see T2)"| B
  DB -.->|backups / subpoena| X([Third parties])
```

What crosses boundary A → B: username, the auth verifier (HKDF output, never the password),
wrapped keys, vault ciphertext (padded to 1 KiB), and the client IP via HTTPS.
What never crosses: the password, Secret Key, recovery key, KEK, DEK, or plaintext profile.

## 2. Assets

| Asset | Where | Impact if exposed |
|---|---|---|
| Profile plaintext (income, debts, balances, goals) | device memory only | High: the reason the product exists |
| Password | user's memory, briefly in tab memory | High: likely reused elsewhere |
| Secret Key, recovery key | device storage, Emergency Kit | High when combined with a password or dump |
| Account metadata (username, timestamps, vault size bucket, IP) | server | Medium: shows that someone uses a financial-planning tool, and roughly when and how much |

## 3. Attackers

### T1 — Database thief (stolen DB, backup or replica)

**Gets today:**
- usernames, creation and update times
- KDF salt and iteration count
- `scrypt(authVerifier)` and `scrypt(recoveryVerifier)`
- `wrappedDek`, `recovery.wrappedDek` and vault ciphertext, with its 1 KiB size bucket (sizes in the red-team dump: 1.9 KB to 12.8 KB)

**Cannot:**
- **Test password guesses offline.** Every password-derived value also depends on the 160-bit
  Secret Key (PROTOCOL §3). To check a guess, the thief has to guess the SK too: 2¹⁶⁰ work per
  account, whatever the password. This is 1Password's stated reason for 2SKD (white paper
  §4.1.3, "Making verifiers uncrackable with 2SKD").
- Replay a verifier. The server stores only `scrypt(verifier)` (RFC 7914).
- Brute-force a recovery key: 160 bits.

**Compared with LastPass 2022.** LastPass's notice of December 22, 2022 says the stolen vault
backup held "unencrypted data, such as website URLs" alongside encrypted fields, protected by
a master-password-only PBKDF2. Its "100,100 iterations" default did not cover accounts set up
before that default (the legacy-iteration claim is from third-party analyses that were not
retrieved, so treat it as unverified). The lessons applied here:
1. No plaintext fields at all. Even the vault's field names are inside the ciphertext.
2. The KDF is upgraded automatically at sign-in (PROTOCOL §7.2 step 5).
3. Stored data is useless for guessing (2SKD), so the iteration count is not the last line of defense.

**Status: Fixed** for content and offline guessing. **Accepted** for metadata (usernames, timing,
size bucket). That would need private information retrieval or an anonymous-credential design,
which is out of proportion for this product.

### T2 — Malicious operator, or tampered JavaScript delivery

This is the central weakness of all browser-based end-to-end encryption. Whoever controls the
JS the tab runs can read the password and Secret Key as they are typed, or the DEK after unlock.

**Gets today:** everything, for every user who signs in while the tampered code is served.

**What v2 changed:**
- SRI `sha384` on every script and stylesheet in `index.html`. This stops a compromised CDN or
  static bucket from swapping bundles. It does **not** stop a compromised origin, which serves
  `index.html` itself and can drop or change the hashes.
- The client now refuses server-supplied KDF parameters below 600 000 iterations or with a short
  salt. Without code tampering, a malicious API can no longer weaken stretching.
- Strict CSP (`script-src 'self'`, no inline) limits *injection* (XSS), which is a different
  path from *delivery*.

**Code-trust plan (not yet done; ordered by value per effort):**
1. Reproducible build: publish the `client/dist` hashes per release, so anyone can rebuild and compare.
2. Publish `index.html`'s hash in a transparency log, or in a signed release on a separate
   channel (git tag + signature), so a targeted swap leaves evidence.
3. Ship a signed browser extension or desktop build that pins the bundle hash and refuses
   others. This is the only step that removes "trust the origin on each load".

**Status: Mitigated** (CDN swap, KDF downgrade, XSS). **Accepted** (malicious origin). This is
stated in the product copy ("in the threat model we publish, what we can still see"). The FTC
Safeguards Rule treats data as unencrypted "if the encryption key was accessed by an
unauthorized person" (16 CFR 314.2(m)). So a T2 event would be a notification event, not a
ciphertext-only incident.

### T3 — Server rolls back or forks a user's vault

**Gets today:** a server could try to:
- serve an older vault, undoing a change such as a paid-off debt or a new goal;
- serve a vault under another version label;
- show different devices different histories.

**What v2 changed:**
- The vault version is bound into the GCM AAD (PROTOCOL §5). Relabelling fails the tag check
  (SP 800-38D §7.2: authentication fails, so no plaintext is returned).
- Each device keeps a high-water mark (§6). Serving older than seen is refused. Both cases are
  e2e-tested ("rollback detected", "relabel fails integrity").

**Status: Mitigated.**
- Rollback against a device that has never seen a later version is still undetected. A fresh
  device trusts the first version it sees.
- Fork attacks are still undetected.
- Fixing either needs a hash-chained, client-signed version log. **Accepted** for now.

### T4 — Legal compulsion (subpoena, court order)

**Gets today:** the same as T1 (metadata and ciphertext). A court could also *compel the operator
to become T2* for one user (a targeted JS change). That is the realistic path, and
it is covered under T2. Request logs: the app writes no access logs, only unexpected server errors (`console.error`).
The in-memory rate limiter keys on IP for 15 minutes. A hosting provider's logs are outside this code.

**Status: Mitigated** (content). **Accepted** (metadata; targeted T2, until the code-trust plan
steps 2–3 exist).

### T5 — Device thief (laptop or phone, locked vault)

**Gets today:**
- `localStorage`: the Secret Key (if "remember" was checked) and the high-water mark.
- No vault data: profile plaintext is never stored on the device. The auto-lock (default 10 min)
  clears keys and profile from memory.

**Can't:** unlock without the password. Online guessing is rate-limited (8 failures per account
per 15 min).

**T5 + T1 combined** (the device's SK *and* a database dump): now offline guessing works at
PBKDF2-600k cost. This is the only scenario where the KDF choice matters, and it is why
Argon2id remains on the list (PROTOCOL §9; RFC 9106 §4).

**Unlocked, unattended device:** the thief has everything until the auto-lock fires. Accepted;
the window is user-configurable.

**Status: Mitigated.**

### T6 — Phished user

A look-alike site collects the username and password. On the user's usual device the real app
never asks for the Secret Key, so a page asking for it is a warning sign. But users can be
talked into typing it, and a real-time phishing proxy can relay everything.

**Gets today:** with password and SK, full access, including changing credentials.
- There is no second factor (TOTP or WebAuthn), and the SK is not a phishing-resistant factor.
- WebAuthn would be. With the PRF extension it could also replace typing the SK.

**Status: Accepted**, with the rationale above. This is the most realistic attack on most
users, so it is listed as the first follow-up in the DEEPENING_REPORT. It also bears on the
Safeguards Rule MFA question (REGULATORY_MEMO §4).

### T7 — Attacker with the user's email

The account has no email address, and there is no email-based reset (the server couldn't
decrypt anything anyway). Recovery needs the recovery key in the Emergency Kit.

**Gets today:** nothing from WellStack. If the user stored the downloaded Emergency Kit in email
or cloud storage, then whoever controls that storage has the SK and recovery key, which together
with the dump is enough (recovery key alone → recover). The app tells users to keep the kit
offline. Usability testing checks whether they do (USABILITY_SCRIPT task 1).

**Status: Fixed** (no email channel). **Accepted** (where users put the kit).

### T8 — Account linking (provider access tokens and synced data)

Linking is read-only and optional. Two things are new on the server: provider access tokens,
and synced balances (PROTOCOL §12).

**Synced data.** Sealed on arrival to the device's P-256 public key, with a fresh ephemeral key
per message and an AAD that binds the blob to its user, link and message. The server has no key
that opens it. A database thief (T1) gets ciphertext. A malicious operator (T2) can't read past
syncs. They *can* read data while it passes through server memory during a fetch, before it is
sealed. That is inherent to server-side aggregation, and it's the reason for the warning below.

**Access tokens.** These must work without the user, so they can't be end-to-end encrypted.
They're encrypted at rest under `LINK_TOKEN_KEY` (AES-256-GCM, AAD = user and link). A DB thief
without the key gets nothing usable. Someone holding both the DB and the key can pull read-only
balances from the provider until the user unlinks or the provider expires the token. They can't
move money: the provider interface has no write calls, and production scopes must be read-only.

**What the user is told:** linking means "WellStack can see these balances while it fetches
them". Typing numbers in by hand keeps the old guarantee (the server never sees them).

**Metadata the server does see:** which institutions a user linked (id and display name, kept
so the Accounts screen can list them), when each was linked and last synced, and how many
sealed blobs are waiting. Not balances, account names or holdings. A DB thief learns "this user
banks with X".

**Transactions (opt-in per link, off by default).** These reveal far more than balances:
where someone shops, what they subscribe to, when they're paid. So:

- **Opt-in.** They're fetched only for a link where the user turned them on. The setting is
  stored on the link (the server learns "this user shares transactions for X", nothing more).
- **Sealed and bounded.** They're sealed exactly like balances, covering 120 days and at most
  1,500 per fetch.
- **Reduced on the device, then discarded.** The device turns them into recurring charges
  (merchant, monthly cost, last charge date) and fee totals. The vault keeps only those.
- **Turning them off** deletes any sealed blob not yet collected and removes what they showed
  from the vault on the device. The only exceptions are charges the user acted on (cancelled
  or kept), which stay as their own records.
- **Same in-memory exposure as balances.** A malicious operator could read transactions in
  memory during a fetch. The Accounts screen says so next to the switch.
- **Throttled.** Toggling can't be used to make the server call the provider more than once a
  minute per link.

**Abuse limits:** manual sync at most once a minute per link. A failing provider marks the link
`needs_reconnect` and does nothing else. Unlinking revokes the token with the provider and
deletes the link and its sealed blobs. Deleting the account revokes every link's token first.
There are at most 20 links per user.

**Status: Mitigated** (sealed at rest, tokens encrypted, read-only). **Accepted** (in-memory
exposure during a fetch, which is inherent). **Open** (KMS integration and the real provider's
security review are needed before production).

## 4. Cryptographic limits accepted

| Limit | Source | Why accepted |
|---|---|---|
| ≤ 2³² GCM encryptions per key with random IVs | SP 800-38D §8.3 | One DEK, one save per debounce. More than 10⁵ years at 1 save per second. |
| Recovery-key HKDF uses a zero salt | RFC 5869 §3.1 (salt optional for uniform IKM) | IKM is 160 uniformly random bits |
| PBKDF2 is not memory-hard | SP 800-132 §5.2; RFC 9106 §1 | Matters only for T1+T5, see above |
| ECDH P-256 for sealing, not a post-quantum KEM | SP 800-56A | Read-only balances with short value lifetime; revisit when a WebCrypto PQ KEM ships |
| JS can't reliably erase memory | — | Buffers are zeroed on a best-effort basis, and the KEK and DEK are non-extractable `CryptoKey`s |

## 5. Out of scope

- Malware on the user's device.
- Browser extensions with page access.
- Shoulder-surfing.
- Denial of service beyond simple rate limiting.
- Side channels in the browser's crypto implementation.

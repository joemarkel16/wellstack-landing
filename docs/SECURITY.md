# WellStack security design

This file is a summary. The authoritative documents are:

- **[THREAT_MODEL.md](THREAT_MODEL.md)**: who we defend against, what each attacker gets today,
  and what we accept.
- **[PROTOCOL.md](PROTOCOL.md)**: the exact key derivation, encryption, recovery and rollback
  protocol (v2).
- **[review/AUDIT_PACKET.md](review/AUDIT_PACKET.md)**: how to review and test it.

## Key hierarchy (protocol v2)

```
password ─PBKDF2-SHA256, 600k, 16-byte salt─▶ P
P ‖ Secret Key (160 bits, device only) ─HKDF-Extract(salt)─▶ root (memory only)
  root ─HKDF "wellstack/v2/auth"─▶ verifier ─▶ server stores scrypt(verifier)
  root ─HKDF "wellstack/v2/kek" ─▶ KEK (non-extractable)
DEK (random AES-256) ─GCM wrap under KEK─▶ wrappedDek (server)
recovery key (160 bits) ─HKDF "recovery/auth|kek"─▶ recovery verifier, recovery KEK ─wrap DEK─▶ server
profile JSON ─pad 1 KiB─AES-256-GCM(DEK, AAD = "wellstack/v2/vault|" ‖ version)─▶ server
```

## What changed from v1, and why

| Change | Attacker it addresses |
|---|---|
| **Secret Key** mixed into key derivation (2SKD) | Database thief can no longer test password guesses offline (T1) |
| Vault version bound into GCM AAD; per-device high-water mark | Server rollback or relabel of a vault (T3) |
| Client refuses KDF params < 600k iterations or short salt | Malicious API downgrading stretching (T2) |
| KDF upgraded automatically at sign-in | Old accounts stuck on weaker settings (LastPass 2022) |
| Recovery rotates both the Secret Key and the recovery key | Recovery after device loss, or after the kit was exposed |
| SRI `sha384` on all scripts and styles | Tampered CDN or static host (T2, partial) |

## Server protections (unchanged from v1)

- Strict CSP (`default-src 'self'`, no inline), `nosniff`, `no-referrer`, COOP/CORP, HSTS in
  production, `no-store` on the API.
- zod validation on every request body. The server enforces the minimum KDF iterations.
- Unknown usernames get a deterministic decoy salt and a dummy scrypt check.
- Rate limits: 20 failures per IP and 8 per account per 15 min.
- Sessions: 256-bit bearer tokens held in memory (the server stores the SHA-256). 15 min idle,
  8 h absolute. Revoked on any credential change.

## Known limitations

These are listed with reasons in THREAT_MODEL:
- Code-delivery trust (T2).
- No phishing-resistant second factor (T6).
- PBKDF2 rather than Argon2id.
- Metadata visible to the server.
- Single-node in-memory sessions and limits.
- The JSON-file store.

**No independent review has been done yet.**

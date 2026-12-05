# WellStack security design

## Goal

A full compromise of the server (database, backups, logs) must not reveal any user's
financial data or password. All encryption and all financial analysis happen client-side.

## Key hierarchy

```
password ─PBKDF2-SHA256, 600k iters, 16-byte per-user salt─▶ root (HKDF key, memory only)
  root ─HKDF info="wellstack/v1/auth"─▶ authVerifier (32 B) ─▶ server stores scrypt(authVerifier)
  root ─HKDF info="wellstack/v1/kek" ─▶ KEK (AES-256-GCM, non-extractable)
DEK (random AES-256) ─AES-GCM wrap under KEK, AAD="wellstack/v1/dek"─▶ wrappedDek (server)
recoveryKey (160-bit, Crockford base32) ─HKDF "recovery/auth" / "recovery/kek"─▶ verifier, KEK₂
DEK ─wrap under KEK₂─▶ recovery.wrappedDek (server)
profile JSON ─pad to 1 KiB─AES-256-GCM(DEK, random 96-bit IV, AAD="wellstack/v1/vault")─▶ vault blob
```

- Auth and encryption keys come from independent HKDF branches: the verifier the server
  sees reveals nothing about the KEK.
- The server re-hashes the verifier with scrypt (N=2¹⁵, r=8) so a database leak does not
  give an attacker a value they can replay to log in.
- The DEK is random, so changing the password only re-wraps it (no bulk re-encryption).
- In-session the DEK is a **non-extractable** `CryptoKey`; it is only re-unwrapped as
  extractable transiently, after re-entering the password, to re-wrap it.

## Server protections

- Strict CSP (`default-src 'self'`, no inline script/style, `frame-ancestors 'none'`),
  `nosniff`, `Referrer-Policy: no-referrer`, COOP/CORP, HSTS in production, `no-store` on API.
- zod validation on every body; minimum PBKDF2 iterations enforced server-side.
- Constant-shape failures: unknown usernames get a deterministic decoy salt and a dummy
  scrypt check, so neither responses nor timing reveal whether an account exists.
- Failed-attempt rate limiting per IP (20/15 min) and per account (8/15 min).
- Sessions: 256-bit random bearer tokens, only SHA-256 stored, 15-min idle / 8-h absolute
  expiry, all revoked on credential change. Recovery sessions last 10 min and can only reset
  credentials. Tokens live in JS memory (not cookies/localStorage), so there is no CSRF surface.
- Vault writes use optimistic concurrency (`expectedVersion`) so devices never silently
  overwrite each other.

## Recovery

Losing both the password and the recovery key means the data is unrecoverable. This is
inherent to zero-knowledge design. Using the recovery key rotates it.

## Known limitations / next steps

- **Code delivery trust**: like all web E2EE, users trust the JavaScript the server serves.
  Mitigations to consider: Subresource Integrity, a signed browser extension or desktop
  build, reproducible builds.
- **PBKDF2** is used because it is native to WebCrypto. Argon2id (via audited WASM) would
  raise the cost of offline guessing against a stolen `wrappedDek`.
- Rate limits and sessions are in-memory (single node). Use Redis or similar to scale out.
- The JSON-file store is for an MVP; move to Postgres behind the `Store` interface.
- Metadata (username, vault size bucket, update times) is visible to the server.
- An XSS bug could use the in-memory key while the vault is unlocked; the CSP is the
  main defense, and auto-lock limits the window.
- Commission an independent security review before handling real customer data.

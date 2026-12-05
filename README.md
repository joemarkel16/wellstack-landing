# WellStack

An end-to-end encrypted personal financial planning app. WellStack computes prioritized next
steps (emergency fund, employer match, debt payoff, retirement, goals) **entirely in the
browser**. The server stores financial data only as ciphertext, plus the account metadata
listed in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Quick start

```bash
npm install
npm run dev        # API on :8787, web app on http://localhost:5173 (proxied)
npm test           # server API + RFC/NIST vectors, property tests, numpy-financial differential tests
node scripts/e2e.cjs         # real-browser end-to-end security checks (after npm run build)
npm run build && npm start   # production: one Node process serves API + built SPA on :8787
```

Environment variables (server):

| Variable       | Default                  | Purpose                                                        |
| -------------- | ------------------------ | -------------------------------------------------------------- |
| `PORT`         | `8787`                   | HTTP port                                                      |
| `DATA_FILE`    | `data/wellstack.json`    | JSON store location (atomic writes, mode 0600)                 |
| `DECOY_SECRET` | random per boot          | Base64 secret for decoy KDF salts; **set a stable one in prod** |
| `LINK_TOKEN_KEY` | random per boot (dev only) | Base64 32-byte key encrypting provider access tokens at rest. **Required when `NODE_ENV=production`**; use a KMS-held key |
| `TRUST_PROXY`  | unset                    | Set `1` behind a reverse proxy so rate limits see client IPs   |

Run behind TLS in production (HSTS is sent when `NODE_ENV=production`).

## Layout

```
server/            Express 5 API (never sees financial plaintext, passwords or keys)
  src/app.ts         routes, validation (zod), rate limiting, auth
  src/security.ts    scrypt verifier hashing, CSP & security headers, limiter
  src/sessions.ts    opaque bearer sessions (hashed, idle + absolute expiry)
  src/store.ts       Store interface + JSON-file implementation
client/            React 19 + Vite SPA
  src/crypto/vault.ts   WebCrypto key hierarchy, vault encryption, recovery keys
  src/engine/advisor.ts on-device planning engine (pure functions, unit tested)
  src/state/session.tsx keys-in-memory session, encrypted autosave, auto-lock
  src/pages/            landing, auth, overview, profile, debt, retirement, security
scripts/           fixture generators (RFC/NIST/numpy-financial), Damodaran data extraction,
                   e2e, KDF benchmark, review-packet generators
```

## Documentation

| Document | What it is |
|---|---|
| [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) | Attackers, what each gets today, and the status of each (fixed, mitigated or accepted) |
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | Protocol v2 spec: password + Secret Key, recovery, rollback detection, options weighed |
| [docs/ADVICE_EVIDENCE.md](docs/ADVICE_EVIDENCE.md) | Source, or "judgment call", for every advice rule; simulation method and results |
| [docs/REGULATORY_MEMO.md](docs/REGULATORY_MEMO.md) | Advisers Act, SEC robo-adviser guidance and FTC Safeguards Rule, with every output phrase classified |
| [docs/review/](docs/review) | Packets for outside reviewers: security audit, red team, CFP® blinded cases, counsel, usability |
| [docs/strategy/](docs/strategy/STRATEGY.md) | Business strategy (draft): Money Found proposition, product spec, guardrails register, validation plan |
| [docs/DEEPENING_REPORT.md](docs/DEEPENING_REPORT.md) | What changed in this revision and why, and what is still unverified |

## Features

- **Financial health score** (0–100) across cash flow, emergency fund, high-interest debt,
  retirement readiness and employer match.
- **Prioritized next steps** following a standard order of operations, each sized to the
  money actually left after higher priorities.
- **Debt planner**: avalanche vs. snowball vs. minimums, month-by-month simulation.
- **Retirement odds**: how often savings would have lasted across 1928–2025 US market history
  (historical start years plus a block bootstrap), and the extra saving that reaches 85%.
- **Security center**: Secret Key on this device, change password, rotate recovery key,
  export/import, delete account, configurable auto-lock.

WellStack provides educational guidance and is not a registered investment adviser. See
[docs/REGULATORY_MEMO.md](docs/REGULATORY_MEMO.md) for the questions that are still open.

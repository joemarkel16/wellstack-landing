# WellStack

An end-to-end encrypted personal financial advisory app. WellStack builds a prioritized
financial plan (emergency fund, employer match, debt payoff, retirement, goals) **entirely
in the browser**. The server only ever stores a hashed login verifier and ciphertext.

## Quick start

```bash
npm install
npm run dev        # API on :8787, web app on http://localhost:5173 (proxied)
npm test           # server API tests + client crypto/advice-engine tests
npm run build && npm start   # production: one Node process serves API + built SPA on :8787
```

Environment variables (server):

| Variable       | Default                  | Purpose                                                        |
| -------------- | ------------------------ | -------------------------------------------------------------- |
| `PORT`         | `8787`                   | HTTP port                                                      |
| `DATA_FILE`    | `data/wellstack.json`    | JSON store location (atomic writes, mode 0600)                 |
| `DECOY_SECRET` | random per boot          | Base64 secret for decoy KDF salts; **set a stable one in prod** |
| `TRUST_PROXY`  | unset                    | Set `1` behind a reverse proxy so rate limits see client IPs   |

Run behind TLS in production (HSTS is sent when `NODE_ENV=production`).

## Layout

```
server/            Express 5 API (zero-knowledge: never sees plaintext or keys)
  src/app.ts         routes, validation (zod), rate limiting, auth
  src/security.ts    scrypt verifier hashing, CSP & security headers, limiter
  src/sessions.ts    opaque bearer sessions (hashed, idle + absolute expiry)
  src/store.ts       Store interface + JSON-file implementation
client/            React 19 + Vite SPA
  src/crypto/vault.ts   WebCrypto key hierarchy, vault encryption, recovery keys
  src/engine/advisor.ts on-device planning engine (pure functions, unit tested)
  src/state/session.tsx keys-in-memory session, encrypted autosave, auto-lock
  src/pages/            landing, auth, overview, profile, debt, retirement, security
docs/SECURITY.md   threat model and cryptographic design
```

## Features

- **Financial health score** (0–100) across cash flow, emergency fund, high-interest debt,
  retirement readiness and employer match.
- **Prioritized next steps** following a standard order of operations, each sized to the
  money actually left after higher priorities.
- **Debt planner**: avalanche vs. snowball vs. minimums, month-by-month simulation.
- **Retirement projection** in today's dollars against a 4%-rule target, with the monthly gap.
- **Security center**: change password, rotate recovery key, export/import, delete account,
  configurable auto-lock.

WellStack provides educational guidance, not individualized regulated financial advice.

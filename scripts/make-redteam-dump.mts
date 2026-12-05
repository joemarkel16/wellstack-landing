/**
 * Builds the red-team database dump with the real client crypto and the real server.
 *   npx tsx scripts/make-redteam-dump.mts <secrets-out-dir>
 *
 * Writes docs/review/redteam/db-dump.json (what a database thief would get) and
 * docs/review/redteam/commitments.json (SHA-256 of nonce ‖ plaintext for each vault).
 * The passwords, Secret Keys, recovery keys and nonces go to <secrets-out-dir>,
 * which must be OUTSIDE the repository. Give it to the coordinator only.
 */
import { createHash, randomBytes as nodeRandom } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import {
  deriveFromPassword,
  deriveFromRecoveryKey,
  encryptJson,
  generateDek,
  generateRecoveryKey,
  generateSecretKey,
  newKdfParams,
  unwrapDek,
  wrapDek,
} from "../client/src/crypto/vault";
import { emptyProfile, sampleProfile, type Profile } from "../client/src/engine/types";
import { createApp } from "../server/src/app";
import { JsonFileStore } from "../server/src/store";

const secretsDir = process.argv[2];
if (!secretsDir || resolve(secretsDir).startsWith(resolve("."))) {
  console.error("usage: tsx scripts/make-redteam-dump.mts <dir outside the repo>");
  process.exit(1);
}

const dbFile = join(mkdtempSync(join(tmpdir(), "ws-redteam-")), "db.json");
const store = await JsonFileStore.open(dbFile);
const server = createApp({ store, decoySecret: nodeRandom(32) }).listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const call = async <T>(method: string, path: string, body?: unknown, token?: string): Promise<T> => {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? undefined : await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data as T;
};

const randomPassword = () => nodeRandom(15).toString("base64url");

async function makeAccount(username: string, password: string, profiles: Profile[]) {
  const kdf = newKdfParams();
  const secretKey = generateSecretKey();
  const { authVerifier, kek } = await deriveFromPassword(password, secretKey, kdf);
  const dek = await generateDek();
  const recoveryKey = generateRecoveryKey();
  const rec = await deriveFromRecoveryKey(recoveryKey);
  const reg = await call<{ token: string; vault: { version: number } }>("POST", "/auth/register", {
    username,
    kdf,
    authVerifier,
    wrappedDek: await wrapDek(dek, kek),
    recovery: { verifier: rec.authVerifier, wrappedDek: await wrapDek(dek, rec.kek) },
    vault: await encryptJson(dek, emptyProfile(), 1),
  });
  let version = reg.vault.version;
  for (const p of profiles) {
    const res = await call<{ version: number }>("PUT", "/vault", { expectedVersion: version, blob: await encryptJson(dek, p, version + 1) }, reg.token);
    version = res.version;
  }
  return { username, password, secretKey, recoveryKey, finalProfile: profiles.at(-1) ?? emptyProfile(), version, dek, token: reg.token };
}

// Realistic edits over time, so the dump has history-shaped version numbers.
const sample = sampleProfile();
const edited = structuredClone(sample);
edited.accounts[0].balance += 750;
const big = structuredClone(sample);
for (let i = 0; i < 60; i++) big.expenses.push({ id: `x${i}`, name: `Subscription ${i}`, monthly: 9.99 + i, kind: "want" });
const tiny = emptyProfile();
tiny.income.monthlyNet = 4100;

const accounts = [
  // Password is DISCLOSED in the brief (it is weak on purpose). The Secret Key is not.
  await makeAccount("rt-weakpw", "Summer2024!", [sample, edited]),
  await makeAccount("rt-sample", randomPassword(), [sample]),
  await makeAccount("rt-tiny", randomPassword(), [tiny]),
  await makeAccount("rt-large", randomPassword(), [sample, big]),
];

// One account that has been through recovery: its first recovery key is spent.
const recovered = await makeAccount("rt-recovered", randomPassword(), [sample]);
{
  const spentRecoveryKey = recovered.recoveryKey;
  const rec = await deriveFromRecoveryKey(spentRecoveryKey);
  const r = await call<{ token: string; recoveryWrappedDek: string }>("POST", "/auth/recover", { username: "rt-recovered", recoveryVerifier: rec.authVerifier });
  const dek = await unwrapDek(r.recoveryWrappedDek, rec.kek, true);
  const kdf = newKdfParams();
  const secretKey = generateSecretKey();
  const password = randomPassword();
  const next = await deriveFromPassword(password, secretKey, kdf);
  const recoveryKey = generateRecoveryKey();
  const nr = await deriveFromRecoveryKey(recoveryKey);
  await call("PUT", "/account/credentials", { kdf, authVerifier: next.authVerifier, wrappedDek: await wrapDek(dek, next.kek), recovery: { verifier: nr.authVerifier, wrappedDek: await wrapDek(dek, nr.kek) } }, r.token);
  Object.assign(recovered, { password, secretKey, recoveryKey, spentRecoveryKey });
  accounts.push(recovered);
}
server.close();

const outDir = "docs/review/redteam";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "db-dump.json"), readFileSync(dbFile));

const commitments: Record<string, { version: number; sha256: string }> = {};
const secrets: Record<string, unknown> = {};
for (const a of accounts) {
  const nonce = nodeRandom(16).toString("hex");
  const plaintext = JSON.stringify(a.finalProfile);
  commitments[a.username] = { version: a.version, sha256: createHash("sha256").update(nonce + plaintext).digest("hex") };
  secrets[a.username] = { password: a.password, secretKey: a.secretKey, recoveryKey: a.recoveryKey, ...("spentRecoveryKey" in a ? { spentRecoveryKey: a.spentRecoveryKey } : {}), nonce, plaintext };
}
writeFileSync(
  join(outDir, "commitments.json"),
  JSON.stringify({ scheme: "sha256(hex nonce ‖ JSON.stringify(profile))", generated: new Date().toISOString(), commitments }, null, 2) + "\n",
);
mkdirSync(secretsDir, { recursive: true });
writeFileSync(join(secretsDir, "redteam-SECRETS-coordinator-only.json"), JSON.stringify(secrets, null, 2));
console.log(`dump: ${outDir}/db-dump.json (${accounts.length} accounts); secrets: ${secretsDir}`);

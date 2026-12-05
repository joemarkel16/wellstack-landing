import express, { type NextFunction, type Request, type Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { SessionManager, type SessionKind } from "./sessions.js";
import { AttemptLimiter, checkVerifier, decoySalt, hashVerifier, securityHeaders } from "./security.js";
import type { LinkRecord, Store, UserRecord } from "./store.js";
import { SandboxProvider, TokenBox, type AggregatorProvider, type SyncPayload } from "./aggregator.js";
import { isP256PublicKey, sealJson } from "./seal.js";

/** Minimum PBKDF2 work factor the server will accept from a client (OWASP 2023+). */
export const MIN_ITERATIONS = 600_000;
const DEFAULT_ITERATIONS = 600_000;

const base64 = (min: number, max: number) =>
  z.string().min(min).max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/, "must be base64");

const username = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[a-zA-Z0-9._@-]+$/, "letters, digits and . _ @ - only");
const verifier = base64(40, 64); // 32-byte HKDF output
const wrappedKey = base64(40, 512); // opaque client envelope
const vaultBlob = base64(16, 2_000_000);
const kdf = z.object({
  alg: z.literal("PBKDF2-SHA256+SK"),
  iterations: z.number().int().min(MIN_ITERATIONS).max(10_000_000),
  salt: base64(16, 64),
});

const schemas = {
  params: z.object({ username }),
  register: z.object({
    username,
    kdf,
    authVerifier: verifier,
    wrappedDek: wrappedKey,
    recovery: z.object({ verifier, wrappedDek: wrappedKey }),
    vault: vaultBlob.optional(),
  }),
  login: z.object({ username, authVerifier: verifier }),
  recover: z.object({ username, recoveryVerifier: verifier }),
  putVault: z.object({ expectedVersion: z.number().int().min(0), blob: vaultBlob }),
  credentials: z.object({
    currentAuthVerifier: verifier.optional(),
    kdf,
    authVerifier: verifier,
    wrappedDek: wrappedKey,
    recovery: z.object({ verifier, wrappedDek: wrappedKey }).optional(),
  }),
  deleteAccount: z.object({ authVerifier: verifier }),
  sealKey: z.object({ publicKey: base64(80, 96), wrappedPrivateKey: base64(40, 1024) }),
  exchange: z.object({ publicToken: z.string().min(8).max(200), transactions: z.boolean().optional() }),
  transactions: z.object({ enabled: z.boolean() }),
};

/** Institutions one user may connect; bounds the user record and provider calls. */
const MAX_LINKS = 20;
/** Minimum gap between syncs of one link; each sync costs a provider call. */
const SYNC_INTERVAL_MS = 60_000;
/** Sealed blobs waiting for the client; older ones are replaced, not piled up. */
const MAX_SEALED_PER_LINK = 3;

class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

interface AuthedRequest extends Request {
  auth?: { userId: string; kind: SessionKind; token: string };
}

export interface AppOptions {
  store: Store;
  sessions?: SessionManager;
  /** Secret used to generate decoy KDF salts for unknown usernames. */
  decoySecret?: Buffer;
  /** Directory of the built client to serve (production). */
  staticDir?: string;
  /** Account aggregation provider; the sandbox by default. */
  provider?: AggregatorProvider;
  /** Encrypts provider access tokens at rest. */
  tokenBox?: TokenBox;
}

export function createApp(opts: AppOptions) {
  const { store } = opts;
  const sessions = opts.sessions ?? new SessionManager();
  const provider = opts.provider ?? new SandboxProvider();
  const tokenBox = opts.tokenBox ?? TokenBox.fromEnv();
  const decoySecret = opts.decoySecret ?? randomBytes(32);
  const ipLimiter = new AttemptLimiter(20, 15 * 60_000);
  const accountLimiter = new AttemptLimiter(8, 15 * 60_000);
  // Used to equalize timing when the username does not exist.
  const dummyHash = hashVerifier(randomBytes(32).toString("base64"));

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
  app.use(securityHeaders);
  app.use("/api", express.json({ limit: "3mb" }), (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  const parse = <T extends z.ZodType>(schema: T, body: unknown): z.infer<T> => {
    const r = schema.safeParse(body);
    if (!r.success) throw new HttpError(400, "INVALID_REQUEST", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    return r.data;
  };

  const requireAuth =
    (...kinds: SessionKind[]) =>
    (req: AuthedRequest, _res: Response, next: NextFunction) => {
      const header = req.get("authorization") ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      const s = token ? sessions.verify(token) : undefined;
      if (!s) return next(new HttpError(401, "UNAUTHENTICATED"));
      if (!kinds.includes(s.kind)) return next(new HttpError(403, "FORBIDDEN"));
      req.auth = { ...s, token };
      next();
    };

  const loadUser = async (req: AuthedRequest) => {
    const u = await store.getUserById(req.auth!.userId);
    if (!u) throw new HttpError(401, "UNAUTHENTICATED");
    return u;
  };

  /** Run a verifier check behind IP + account rate limits. */
  const guardedCheck = async (req: Request, name: string, check: () => Promise<boolean>) => {
    const ipKey = `ip:${req.ip}`;
    const acctKey = `acct:${name.toLowerCase()}`;
    if (ipLimiter.blocked(ipKey) || accountLimiter.blocked(acctKey)) {
      throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Too many failed attempts. Try again later.");
    }
    if (!(await check())) {
      ipLimiter.fail(ipKey);
      accountLimiter.fail(acctKey);
      throw new HttpError(401, "INVALID_CREDENTIALS", "Username or password is incorrect.");
    }
    accountLimiter.reset(acctKey);
  };

  const vaultView = (u: UserRecord) => ({ version: u.vault.version, blob: u.vault.blob, updatedAt: u.vault.updatedAt });

  const r = express.Router();

  r.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Pre-login: the client needs its salt + iteration count to derive keys.
  r.post("/auth/params", async (req, res) => {
    const { username: name } = parse(schemas.params, req.body);
    const u = await store.getUserByName(name);
    res.json({
      kdf: u?.kdf ?? { alg: "PBKDF2-SHA256+SK", iterations: DEFAULT_ITERATIONS, salt: decoySalt(decoySecret, name) },
    });
  });

  r.post("/auth/register", async (req, res) => {
    const body = parse(schemas.register, req.body);
    if (await store.getUserByName(body.username)) throw new HttpError(409, "USERNAME_TAKEN", "That username is taken.");
    const now = new Date().toISOString();
    const recoveryHash = await hashVerifier(body.recovery.verifier);
    const user: UserRecord = {
      id: randomUUID(),
      username: body.username,
      createdAt: now,
      kdf: body.kdf,
      auth: await hashVerifier(body.authVerifier),
      wrappedDek: body.wrappedDek,
      recovery: { ...recoveryHash, wrappedDek: body.recovery.wrappedDek },
      vault: { version: body.vault ? 1 : 0, blob: body.vault ?? null, updatedAt: now },
    };
    try {
      await store.createUser(user);
    } catch (e) {
      if ((e as Error).message === "USERNAME_TAKEN") throw new HttpError(409, "USERNAME_TAKEN", "That username is taken.");
      throw e;
    }
    res.status(201).json({ token: sessions.create(user.id), username: user.username, vault: vaultView(user) });
  });

  r.post("/auth/login", async (req, res) => {
    const body = parse(schemas.login, req.body);
    const u = await store.getUserByName(body.username);
    await guardedCheck(req, body.username, async () =>
      u ? checkVerifier(body.authVerifier, u.auth) : (await checkVerifier(body.authVerifier, await dummyHash), false),
    );
    res.json({ token: sessions.create(u!.id), username: u!.username, wrappedDek: u!.wrappedDek, vault: vaultView(u!) });
  });

  // Recovery: proves possession of the offline recovery key and returns the
  // DEK wrapped under it, plus a short-lived session that can only reset the password.
  r.post("/auth/recover", async (req, res) => {
    const body = parse(schemas.recover, req.body);
    const u = await store.getUserByName(body.username);
    await guardedCheck(req, body.username, async () =>
      u ? checkVerifier(body.recoveryVerifier, u.recovery) : (await checkVerifier(body.recoveryVerifier, await dummyHash), false),
    );
    res.json({ token: sessions.create(u!.id, "recovery"), username: u!.username, recoveryWrappedDek: u!.recovery.wrappedDek });
  });

  r.post("/auth/logout", requireAuth("full", "recovery"), (req: AuthedRequest, res) => {
    sessions.revoke(req.auth!.token);
    res.status(204).end();
  });

  r.get("/account", requireAuth("full"), async (req: AuthedRequest, res) => {
    const u = await loadUser(req);
    res.json({ username: u.username, createdAt: u.createdAt, kdf: { alg: u.kdf.alg, iterations: u.kdf.iterations } });
  });

  r.get("/vault", requireAuth("full"), async (req: AuthedRequest, res) => {
    res.json(vaultView(await loadUser(req)));
  });

  // Optimistic concurrency: a write must name the version it was based on, so
  // two open tabs can never silently overwrite each other's encrypted vault.
  r.put("/vault", requireAuth("full"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.putVault, req.body);
    let conflict = false;
    const u = await store.updateUser(req.auth!.userId, (cur) => {
      if (cur.vault.version !== body.expectedVersion) {
        conflict = true;
        return cur;
      }
      return { ...cur, vault: { version: cur.vault.version + 1, blob: body.blob, updatedAt: new Date().toISOString() } };
    });
    if (conflict) return res.status(409).json({ error: "VERSION_CONFLICT", vault: vaultView(u) });
    res.json(vaultView(u));
  });

  // Change password (full session + current verifier) or reset it (recovery session).
  r.put("/account/credentials", requireAuth("full", "recovery"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.credentials, req.body);
    const u = await loadUser(req);
    if (req.auth!.kind === "full") {
      if (!body.currentAuthVerifier) throw new HttpError(400, "INVALID_REQUEST", "currentAuthVerifier is required");
      await guardedCheck(req, u.username, () => checkVerifier(body.currentAuthVerifier!, u.auth));
    }
    const auth = await hashVerifier(body.authVerifier);
    const recovery = body.recovery
      ? { ...(await hashVerifier(body.recovery.verifier)), wrappedDek: body.recovery.wrappedDek }
      : u.recovery;
    await store.updateUser(u.id, (cur) => ({ ...cur, kdf: body.kdf, auth, wrappedDek: body.wrappedDek, recovery }));
    // Credentials changed: every existing session (other devices, the recovery session) is revoked.
    sessions.revokeAllFor(u.id);
    res.json({ token: sessions.create(u.id) });
  });

  // ---------- account linking (read-only aggregation, sealed to the user's key) ----------

  const linkView = (l: LinkRecord) => ({
    id: l.id,
    institution: l.institution,
    createdAt: l.createdAt,
    lastSyncAt: l.lastSyncAt,
    status: l.status,
    transactions: !!l.transactions,
  });

  r.get("/link/key", requireAuth("full"), async (req: AuthedRequest, res) => {
    const u = await loadUser(req);
    res.json({ sealKey: u.sealKey ? { publicKey: u.sealKey.publicKey, wrappedPrivateKey: u.sealKey.wrappedPrivateKey } : null });
  });

  // Setting a new key discards anything sealed to the old one.
  r.put("/link/key", requireAuth("full"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.sealKey, req.body);
    if (!isP256PublicKey(body.publicKey)) throw new HttpError(400, "INVALID_REQUEST", "publicKey must be a raw P-256 point");
    await store.updateUser(req.auth!.userId, (cur) => ({
      ...cur,
      sealKey: { ...body, createdAt: new Date().toISOString() },
      sealed: [],
    }));
    res.status(204).end();
  });

  r.get("/link/institutions", requireAuth("full"), (_req, res) => {
    res.json({ provider: provider.name, institutions: provider.institutions() });
  });

  r.get("/links", requireAuth("full"), async (req: AuthedRequest, res) => {
    res.json({ links: ((await loadUser(req)).links ?? []).map(linkView) });
  });

  /** Fetch from the provider and store the result sealed to the user's key. Never logs data. */
  const syncLink = async (u: UserRecord, link: LinkRecord): Promise<LinkRecord> => {
    if (!u.sealKey) throw new HttpError(409, "NO_SEAL_KEY", "Set up a sealing key before linking.");
    let data: Awaited<ReturnType<AggregatorProvider["fetch"]>>;
    try {
      data = await provider.fetch(tokenBox.open(link.token, `${u.id}|${link.id}`), { transactions: !!link.transactions });
    } catch {
      const failed = { ...link, status: "needs_reconnect" as const };
      await store.updateUser(u.id, (cur) => ({ ...cur, links: (cur.links ?? []).map((l) => (l.id === link.id ? failed : l)) }));
      return failed;
    }
    const now = new Date().toISOString();
    const payload: SyncPayload = { ...data, linkId: link.id, provider: provider.name, fetchedAt: now };
    const sealedId = randomUUID();
    const blob = await sealJson(u.sealKey.publicKey, payload, `${u.id}|${link.id}|${sealedId}`);
    const synced = { ...link, lastSyncAt: now, status: "ok" as const };
    await store.updateUser(u.id, (cur) => {
      const others = (cur.sealed ?? []).filter((x) => x.linkId !== link.id);
      const mine = (cur.sealed ?? []).filter((x) => x.linkId === link.id).slice(-(MAX_SEALED_PER_LINK - 1));
      return {
        ...cur,
        links: (cur.links ?? []).map((l) => (l.id === link.id ? synced : l)),
        sealed: [...others, ...mine, { id: sealedId, linkId: link.id, createdAt: now, blob }],
      };
    });
    return synced;
  };

  r.post("/link/exchange", requireAuth("full"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.exchange, req.body);
    const u = await loadUser(req);
    if (!u.sealKey) throw new HttpError(409, "NO_SEAL_KEY", "Set up a sealing key before linking.");
    if ((u.links ?? []).length >= MAX_LINKS) throw new HttpError(409, "TOO_MANY_LINKS", `You can connect up to ${MAX_LINKS} institutions.`);
    let exchanged: Awaited<ReturnType<AggregatorProvider["exchange"]>>;
    try {
      exchanged = await provider.exchange(body.publicToken);
    } catch {
      throw new HttpError(400, "LINK_FAILED", "That connection didn't work. Try again.");
    }
    const id = randomUUID();
    const link: LinkRecord = {
      id,
      provider: provider.name,
      institution: { id: exchanged.institution.id, name: exchanged.institution.name },
      token: tokenBox.seal(exchanged.accessToken, `${u.id}|${id}`),
      createdAt: new Date().toISOString(),
      status: "ok",
      ...(body.transactions ? { transactions: true, transactionsChangedAt: new Date().toISOString() } : {}),
    };
    await store.updateUser(u.id, (cur) => ({ ...cur, links: [...(cur.links ?? []), link] }));
    const synced = await syncLink({ ...u, links: [...(u.links ?? []), link] }, link);
    res.status(201).json({ link: linkView(synced) });
  });

  r.post("/link/:id/sync", requireAuth("full"), async (req: AuthedRequest, res) => {
    const u = await loadUser(req);
    const link = (u.links ?? []).find((l) => l.id === req.params.id);
    if (!link) throw new HttpError(404, "NOT_FOUND");
    if (link.lastSyncAt && Date.now() - Date.parse(link.lastSyncAt) < SYNC_INTERVAL_MS) {
      return res.json({ link: linkView(link), skipped: true });
    }
    res.json({ link: linkView(await syncLink(u, link)) });
  });

  /**
   * Turn transactions on or off for one link. Turning them on fetches at once, unless the choice
   * changed within the sync interval (so toggling can't be used to hammer the provider).
   */
  r.put("/link/:id/transactions", requireAuth("full"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.transactions, req.body);
    const u = await loadUser(req);
    const link = (u.links ?? []).find((l) => l.id === req.params.id);
    if (!link) throw new HttpError(404, "NOT_FOUND");
    const now = new Date().toISOString();
    const recent = link.transactionsChangedAt && Date.now() - Date.parse(link.transactionsChangedAt) < SYNC_INTERVAL_MS;
    const changed: LinkRecord = { ...link, transactions: body.enabled, transactionsChangedAt: now };
    await store.updateUser(u.id, (cur) => ({
      ...cur,
      links: (cur.links ?? []).map((l) => (l.id === link.id ? changed : l)),
      // Turning them off also drops anything sealed but not yet collected.
      sealed: body.enabled ? cur.sealed : (cur.sealed ?? []).filter((x) => x.linkId !== link.id),
    }));
    const out = body.enabled && !recent ? await syncLink({ ...u, links: (u.links ?? []).map((l) => (l.id === link.id ? changed : l)) }, changed) : changed;
    res.json({ link: linkView(out) });
  });

  r.delete("/link/:id", requireAuth("full"), async (req: AuthedRequest, res) => {
    const u = await loadUser(req);
    const link = (u.links ?? []).find((l) => l.id === req.params.id);
    if (!link) throw new HttpError(404, "NOT_FOUND");
    try {
      await provider.revoke(tokenBox.open(link.token, `${u.id}|${link.id}`));
    } catch {
      // A token we can no longer open is already useless; remove the record either way.
    }
    await store.updateUser(u.id, (cur) => ({
      ...cur,
      links: (cur.links ?? []).filter((l) => l.id !== link.id),
      sealed: (cur.sealed ?? []).filter((s) => s.linkId !== link.id),
    }));
    res.status(204).end();
  });

  r.get("/sync", requireAuth("full"), async (req: AuthedRequest, res) => {
    const u = await loadUser(req);
    res.json({ sealed: (u.sealed ?? []).map(({ id, linkId, createdAt, blob }) => ({ id, linkId, createdAt, blob, context: `${u.id}|${linkId}|${id}` })) });
  });

  // The client deletes a blob once it has merged it into the vault.
  r.delete("/sync/:id", requireAuth("full"), async (req: AuthedRequest, res) => {
    await store.updateUser(req.auth!.userId, (cur) => ({ ...cur, sealed: (cur.sealed ?? []).filter((s) => s.id !== req.params.id) }));
    res.status(204).end();
  });

  r.delete("/account", requireAuth("full"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.deleteAccount, req.body);
    const u = await loadUser(req);
    await guardedCheck(req, u.username, () => checkVerifier(body.authVerifier, u.auth));
    // Revoke provider access first, so no read access outlives the account.
    await Promise.all(
      (u.links ?? []).map((l) => Promise.resolve().then(() => provider.revoke(tokenBox.open(l.token, `${u.id}|${l.id}`))).catch(() => {})),
    );
    await store.deleteUser(u.id);
    sessions.revokeAllFor(u.id);
    res.status(204).end();
  });

  app.use("/api", r);
  app.use("/api", (_req, _res, next) => next(new HttpError(404, "NOT_FOUND")));

  if (opts.staticDir && existsSync(opts.staticDir)) {
    const dir = opts.staticDir;
    app.use(express.static(dir, { index: false, maxAge: "1h" }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dir, "index.html")));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.code, message: err.message });
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 413) return res.status(status).json({ error: "INVALID_REQUEST" });
    console.error(err);
    res.status(500).json({ error: "INTERNAL" });
  });

  return app;
}

import express, { type NextFunction, type Request, type Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { SessionManager, type SessionKind } from "./sessions.js";
import { AttemptLimiter, checkVerifier, decoySalt, hashVerifier, securityHeaders } from "./security.js";
import type { Store, UserRecord } from "./store.js";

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
};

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
}

export function createApp(opts: AppOptions) {
  const { store } = opts;
  const sessions = opts.sessions ?? new SessionManager();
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

  r.delete("/account", requireAuth("full"), async (req: AuthedRequest, res) => {
    const body = parse(schemas.deleteAccount, req.body);
    const u = await loadUser(req);
    await guardedCheck(req, u.username, () => checkVerifier(body.authVerifier, u.auth));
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

import { randomBytes } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryStore } from "../src/store.js";

const rb = (n: number) => randomBytes(n).toString("base64");

function newUser(username = "alice") {
  return {
    username,
    kdf: { alg: "PBKDF2-SHA256+SK" as const, iterations: 600_000, salt: rb(16) },
    authVerifier: rb(32),
    wrappedDek: rb(60),
    recovery: { verifier: rb(32), wrappedDek: rb(60) },
  };
}

describe("WellStack API", () => {
  let app: ReturnType<typeof createApp>;
  let store: MemoryStore;
  beforeEach(() => {
    store = new MemoryStore();
    app = createApp({ store, decoySecret: Buffer.alloc(32, 7) });
  });

  async function register(u = newUser()) {
    const res = await request(app).post("/api/auth/register").send(u).expect(201);
    return { ...u, token: res.body.token as string };
  }

  it("sets strict security headers", async () => {
    const res = await request(app).get("/api/health").expect(200);
    expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("registers, logs in and never stores the verifier in plaintext", async () => {
    const u = await register();
    const stored = await store.getUserByName("alice");
    expect(JSON.stringify(stored)).not.toContain(u.authVerifier);
    expect(JSON.stringify(stored)).not.toContain(u.recovery.verifier);

    const res = await request(app).post("/api/auth/login").send({ username: "ALICE", authVerifier: u.authVerifier }).expect(200);
    expect(res.body.wrappedDek).toBe(u.wrappedDek);
    expect(res.body.vault.version).toBe(0);
  });

  it("rejects weak KDF parameters and duplicate usernames", async () => {
    const weak = newUser("bob");
    weak.kdf.iterations = 1000;
    await request(app).post("/api/auth/register").send(weak).expect(400);
    await register(newUser("carol"));
    await request(app).post("/api/auth/register").send(newUser("Carol")).expect(409);
  });

  it("returns real KDF params for users and stable decoys for unknown names", async () => {
    const u = await register();
    const real = await request(app).post("/api/auth/params").send({ username: "alice" });
    expect(real.body.kdf.salt).toBe(u.kdf.salt);
    const a = await request(app).post("/api/auth/params").send({ username: "nobody" });
    const b = await request(app).post("/api/auth/params").send({ username: "nobody" });
    expect(a.body.kdf.salt).toBe(b.body.kdf.salt);
    expect(a.body.kdf.iterations).toBe(600_000);
  });

  it("gives the same error for a wrong password and an unknown user", async () => {
    await register();
    const wrong = await request(app).post("/api/auth/login").send({ username: "alice", authVerifier: rb(32) }).expect(401);
    const missing = await request(app).post("/api/auth/login").send({ username: "ghost", authVerifier: rb(32) }).expect(401);
    expect(wrong.body).toEqual(missing.body);
  });

  it("rate-limits repeated failed logins", async () => {
    const u = await register();
    for (let i = 0; i < 8; i++) {
      await request(app).post("/api/auth/login").send({ username: "alice", authVerifier: rb(32) }).expect(401);
    }
    await request(app).post("/api/auth/login").send({ username: "alice", authVerifier: u.authVerifier }).expect(429);
  });

  it("stores the vault with optimistic concurrency", async () => {
    const { token } = await register();
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).get("/api/vault").expect(401);
    const v1 = await request(app).put("/api/vault").set(auth).send({ expectedVersion: 0, blob: rb(64) }).expect(200);
    expect(v1.body.version).toBe(1);
    const conflict = await request(app).put("/api/vault").set(auth).send({ expectedVersion: 0, blob: rb(64) }).expect(409);
    expect(conflict.body.vault.version).toBe(1);
    await request(app).put("/api/vault").set(auth).send({ expectedVersion: 1, blob: rb(64) }).expect(200);
  });

  it("changes the password, revoking old sessions", async () => {
    const u = await register();
    const next = newUser();
    await request(app)
      .put("/api/account/credentials")
      .set({ Authorization: `Bearer ${u.token}` })
      .send({ currentAuthVerifier: rb(32), kdf: next.kdf, authVerifier: next.authVerifier, wrappedDek: next.wrappedDek })
      .expect(401);
    const ok = await request(app)
      .put("/api/account/credentials")
      .set({ Authorization: `Bearer ${u.token}` })
      .send({ currentAuthVerifier: u.authVerifier, kdf: next.kdf, authVerifier: next.authVerifier, wrappedDek: next.wrappedDek })
      .expect(200);
    await request(app).get("/api/vault").set({ Authorization: `Bearer ${u.token}` }).expect(401);
    await request(app).get("/api/vault").set({ Authorization: `Bearer ${ok.body.token}` }).expect(200);
    await request(app).post("/api/auth/login").send({ username: "alice", authVerifier: next.authVerifier }).expect(200);
  });

  it("recovers an account with the recovery key; recovery sessions are restricted", async () => {
    const u = await register();
    const rec = await request(app).post("/api/auth/recover").send({ username: "alice", recoveryVerifier: u.recovery.verifier }).expect(200);
    expect(rec.body.recoveryWrappedDek).toBe(u.recovery.wrappedDek);
    const auth = { Authorization: `Bearer ${rec.body.token}` };
    await request(app).get("/api/vault").set(auth).expect(403);
    const next = newUser();
    await request(app)
      .put("/api/account/credentials")
      .set(auth)
      .send({ kdf: next.kdf, authVerifier: next.authVerifier, wrappedDek: next.wrappedDek })
      .expect(200);
    await request(app).post("/api/auth/login").send({ username: "alice", authVerifier: next.authVerifier }).expect(200);
  });

  it("deletes the account", async () => {
    const u = await register();
    await request(app).delete("/api/account").set({ Authorization: `Bearer ${u.token}` }).send({ authVerifier: u.authVerifier }).expect(204);
    expect(await store.getUserByName("alice")).toBeUndefined();
  });
});

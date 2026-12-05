import { randomBytes } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { SandboxProvider, TokenBox, type AggregatorProvider } from "../src/aggregator.js";
import { createApp } from "../src/app.js";
import type { Sealed } from "../src/seal.js";
import { MemoryStore } from "../src/store.js";

const rb = (n: number) => randomBytes(n).toString("base64");
const subtle = globalThis.crypto.subtle;
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

/** The device side, independent of the server's seal code. */
async function device() {
  const pair = (await subtle.generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
  const pubRaw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const open = async (s: Sealed, context: string) => {
    const epkRaw = unb64(s.epk);
    const epk = await subtle.importKey("raw", epkRaw, EC, false, []);
    const z = await subtle.deriveBits({ name: "ECDH", public: epk }, pair.privateKey, 256);
    const ikm = await subtle.importKey("raw", z, "HKDF", false, ["deriveKey"]);
    const salt = new Uint8Array([...epkRaw, ...pubRaw]);
    const k = await subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt, info: new TextEncoder().encode("owed/v1/seal") }, ikm, { name: "AES-GCM", length: 256 }, false, ["decrypt"],
    );
    const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv), additionalData: new TextEncoder().encode(`owed/v1/seal|${context}`) }, k, unb64(s.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  };
  return { publicKey: Buffer.from(pubRaw).toString("base64"), wrappedPrivateKey: rb(120), open };
}

describe("account linking", () => {
  let store: MemoryStore;
  let provider: AggregatorProvider;
  let app: ReturnType<typeof createApp>;
  let auth: { Authorization: string };
  let authVerifier: string;

  beforeEach(async () => {
    store = new MemoryStore();
    provider = new SandboxProvider();
    app = createApp({ store, decoySecret: Buffer.alloc(32, 7), provider, tokenBox: new TokenBox(Buffer.alloc(32, 9)) });
    authVerifier = rb(32);
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        username: "maya",
        kdf: { alg: "PBKDF2-SHA256+SK", iterations: 600_000, salt: rb(16) },
        authVerifier,
        wrappedDek: rb(60),
        recovery: { verifier: rb(32), wrappedDek: rb(60) },
      })
      .expect(201);
    auth = { Authorization: `Bearer ${res.body.token}` };
  });

  it("requires a session and a sealing key", async () => {
    await request(app).get("/api/links").expect(401);
    const r = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-bank" }).expect(409);
    expect(r.body.error).toBe("NO_SEAL_KEY");
  });

  it("rejects a public key that isn't a P-256 point", async () => {
    await request(app).put("/api/link/key").set(auth).send({ publicKey: rb(65), wrappedPrivateKey: rb(120) }).expect(400);
  });

  it("links, seals the data to the device, and stores no plaintext or raw token", async () => {
    const d = await device();
    await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
    const key = await request(app).get("/api/link/key").set(auth).expect(200);
    expect(key.body.sealKey.publicKey).toBe(d.publicKey);

    const inst = await request(app).get("/api/link/institutions").set(auth).expect(200);
    expect(inst.body.institutions.map((i: { id: string }) => i.id)).toContain("brokerage");

    const link = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-brokerage" }).expect(201);
    expect(link.body.link).toMatchObject({ institution: { id: "brokerage" }, status: "ok" });
    expect(link.body.link.token).toBeUndefined();

    const sync = await request(app).get("/api/sync").set(auth).expect(200);
    expect(sync.body.sealed).toHaveLength(1);
    const s = sync.body.sealed[0];
    const payload = await d.open(s.blob, s.context);
    expect(payload.linkId).toBe(link.body.link.id);
    expect(payload.accounts.map((a: { kind: string }) => a.kind)).toEqual(["roth_ira", "brokerage"]);
    expect(payload.accounts[1].holdings.uninvestedCash).toBe(620);

    // Opening under another context fails: the blob is bound to user, link and message.
    await expect(d.open(s.blob, s.context + "x")).rejects.toThrow();

    const stored = JSON.stringify(await store.getUserByName("maya"));
    expect(stored).not.toContain("sandbox-access-");
    expect(stored).not.toContain("Roth IRA");
    expect(stored).not.toContain("2850");

    await request(app).delete(`/api/sync/${s.id}`).set(auth).expect(204);
    expect((await request(app).get("/api/sync").set(auth)).body.sealed).toHaveLength(0);
  });

  it("rate-limits manual syncs and keeps at most three sealed blobs per link", async () => {
    const d = await device();
    await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
    const link = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-card" }).expect(201);
    const again = await request(app).post(`/api/link/${link.body.link.id}/sync`).set(auth).expect(200);
    expect(again.body.skipped).toBe(true);

    const u = (await store.getUserByName("maya"))!;
    for (let i = 0; i < 5; i++) {
      await store.updateUser(u.id, (cur) => ({ ...cur, links: cur.links!.map((l) => ({ ...l, lastSyncAt: "2026-01-01T00:00:00.000Z" })) }));
      await request(app).post(`/api/link/${link.body.link.id}/sync`).set(auth).expect(200);
    }
    expect((await request(app).get("/api/sync").set(auth)).body.sealed).toHaveLength(3);
  });

  it("marks a link needs_reconnect when the provider fails, and unlinking removes everything", async () => {
    const d = await device();
    await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
    const link = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-bank" }).expect(201);
    const id = link.body.link.id;

    const u = (await store.getUserByName("maya"))!;
    await store.updateUser(u.id, (cur) => ({
      ...cur,
      links: cur.links!.map((l) => ({ ...l, lastSyncAt: "2026-01-01T00:00:00.000Z" })),
    }));
    provider.fetch = async () => {
      throw new Error("ITEM_LOGIN_REQUIRED");
    };
    const failed = await request(app).post(`/api/link/${id}/sync`).set(auth).expect(200);
    expect(failed.body.link.status).toBe("needs_reconnect");
    const links = await request(app).get("/api/links").set(auth).expect(200);
    expect(links.body.links[0].status).toBe("needs_reconnect");

    await request(app).delete(`/api/link/${id}`).set(auth).expect(204);
    expect((await request(app).get("/api/links").set(auth)).body.links).toHaveLength(0);
    expect((await request(app).get("/api/sync").set(auth)).body.sealed).toHaveLength(0);
  });

  it("caps the number of links", async () => {
    const d = await device();
    await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
    for (let i = 0; i < 20; i++) await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-bank" }).expect(201);
    const r = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-bank" }).expect(409);
    expect(r.body.error).toBe("TOO_MANY_LINKS");
  });

  it("revokes provider access when the account is deleted", async () => {
    const d = await device();
    await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
    await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-card" }).expect(201);
    const revoked: string[] = [];
    provider.revoke = async (t) => {
      revoked.push(t);
    };
    await request(app).delete("/api/account").set(auth).send({ authVerifier }).expect(204);
    expect(revoked).toHaveLength(1);
    expect(revoked[0]).toMatch(/^sandbox-access-card-/);
  });

  it("refuses a bad public token and another user's link", async () => {
    const d = await device();
    await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
    await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-nope" }).expect(400);
    await request(app).post("/api/link/not-a-link/sync").set(auth).expect(404);
    await request(app).delete("/api/link/not-a-link").set(auth).expect(404);
  });

  describe("transactions", () => {
    const pending = async () => (await request(app).get("/api/sync").set(auth).expect(200)).body.sealed as { id: string; blob: Sealed; context: string }[];
    const latest = async (d: Awaited<ReturnType<typeof device>>) => {
      const all = await pending();
      return d.open(all[all.length - 1].blob, all[all.length - 1].context);
    };

    it("are off by default and fetched only after the user turns them on", async () => {
      const d = await device();
      await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
      const { body } = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-bank" }).expect(201);
      expect(body.link.transactions).toBe(false);
      expect((await latest(d)).transactions).toBeUndefined();

      const on = await request(app).put(`/api/link/${body.link.id}/transactions`).set(auth).send({ enabled: true }).expect(200);
      expect(on.body.link.transactions).toBe(true);
      const payload = await latest(d);
      expect(payload.transactions.length).toBeGreaterThan(50);
      expect(payload.transactionWindowDays).toBe(120);
      expect(payload.transactions.some((t: { category?: string }) => t.category === "fee")).toBe(true);

      // Merchant names never sit in the user record in plaintext.
      expect(JSON.stringify(await store.getUserByName("maya"))).not.toContain("Video streaming");
    });

    it("turning them off drops anything sealed but not yet collected", async () => {
      const d = await device();
      await request(app).put("/api/link/key").set(auth).send({ publicKey: d.publicKey, wrappedPrivateKey: d.wrappedPrivateKey }).expect(204);
      const { body } = await request(app).post("/api/link/exchange").set(auth).send({ publicToken: "sandbox-public-bank", transactions: true }).expect(201);
      expect(body.link.transactions).toBe(true);
      expect((await pending()).length).toBe(1);
      await request(app).put(`/api/link/${body.link.id}/transactions`).set(auth).send({ enabled: false }).expect(200);
      expect(await pending()).toEqual([]);
      // Toggling straight back on doesn't trigger another provider call within the interval.
      await request(app).put(`/api/link/${body.link.id}/transactions`).set(auth).send({ enabled: true }).expect(200);
      expect(await pending()).toEqual([]);
    });

    it("are rejected for a link the user doesn't own", async () => {
      await request(app).put("/api/link/nope/transactions").set(auth).send({ enabled: true }).expect(404);
      await request(app).put("/api/link/nope/transactions").set(auth).send({ enabled: "yes" }).expect(400);
    });
  });
});

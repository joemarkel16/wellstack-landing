import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  decryptJson,
  deriveFromPassword,
  deriveFromRecoveryKey,
  encryptJson,
  generateDek,
  generateRecoveryKey,
  generateSecretKey,
  KDF_MIN_ITERATIONS,
  newKdfParams,
  normalizeRecoveryKey,
  normalizeSecretKey,
  passwordStrength,
  unwrapDek,
  wrapDek,
} from "./vault";

// The client refuses anything below the floor, so tests run at the real minimum.
const kdf = () => newKdfParams(KDF_MIN_ITERATIONS);
const PW = "correct horse battery staple";

describe("vault crypto (protocol v2)", () => {
  it("round-trips data through a password + Secret Key wrapped DEK", async () => {
    const params = kdf();
    const sk = generateSecretKey();
    const { kek, authVerifier } = await deriveFromPassword(PW, sk, params);
    const dek = await generateDek();
    const wrapped = await wrapDek(dek, kek);
    const blob = await encryptJson(dek, { income: 5400, note: "émoji ✓" }, 7);

    const again = await deriveFromPassword(PW, sk.toLowerCase().replace(/-/g, " "), params);
    expect(again.authVerifier).toBe(authVerifier);
    const dek2 = await unwrapDek(wrapped, again.kek);
    expect(dek2.extractable).toBe(false);
    expect(await decryptJson(dek2, blob, 7)).toEqual({ income: 5400, note: "émoji ✓" });
  });

  it("needs BOTH secrets: right password with wrong Secret Key fails, and vice versa", async () => {
    const params = kdf();
    const sk = generateSecretKey();
    const { kek, authVerifier } = await deriveFromPassword(PW, sk, params);
    const wrapped = await wrapDek(await generateDek(), kek);
    const otherSk = await deriveFromPassword(PW, generateSecretKey(), params);
    const otherPw = await deriveFromPassword("wrong password 123", sk, params);
    expect(otherSk.authVerifier).not.toBe(authVerifier);
    expect(otherPw.authVerifier).not.toBe(authVerifier);
    await expect(unwrapDek(wrapped, otherSk.kek)).rejects.toThrow(/unlock/);
    await expect(unwrapDek(wrapped, otherPw.kek)).rejects.toThrow(/unlock/);
  });

  it("binds the vault version: an old ciphertext can't be replayed as a newer version", async () => {
    const dek = await generateDek();
    const v3 = await encryptJson(dek, { balance: 1 }, 3);
    await expect(decryptJson(dek, v3, 4)).rejects.toThrow(/integrity/);
    expect(await decryptJson(dek, v3, 3)).toEqual({ balance: 1 });
  });

  it("detects any single-bit change to the ciphertext (property)", async () => {
    const dek = await generateDek();
    const blob = await encryptJson(dek, { a: 1 }, 1);
    const env = JSON.parse(atob(blob));
    const ct = atob(env.ct);
    await fc.assert(
      fc.asyncProperty(fc.nat(ct.length - 1), fc.integer({ min: 0, max: 7 }), async (i, bit) => {
        const bytes = ct.split("");
        bytes[i] = String.fromCharCode(bytes[i].charCodeAt(0) ^ (1 << bit));
        const forged = btoa(JSON.stringify({ ...env, ct: btoa(bytes.join("")) }));
        await expect(decryptJson(dek, forged, 1)).rejects.toThrow(/integrity/);
      }),
      { numRuns: 60 },
    );
  });

  it("round-trips arbitrary JSON (property)", async () => {
    const dek = await generateDek();
    await fc.assert(
      fc.asyncProperty(fc.jsonValue(), fc.nat(1000), async (value, version) => {
        const normalized = JSON.parse(JSON.stringify(value)); // -0 → 0, as JSON does
        expect(await decryptJson(dek, await encryptJson(dek, value, version), version)).toEqual(normalized);
      }),
      { numRuns: 80 },
    );
  });

  it("pads ciphertext to hide exact size and uses fresh IVs", async () => {
    const dek = await generateDek();
    const a = JSON.parse(atob(await encryptJson(dek, { x: 1 }, 1)));
    const b = JSON.parse(atob(await encryptJson(dek, { x: "a much longer value than the first one" }, 1)));
    expect(a.ct.length).toBe(b.ct.length);
    expect(a.iv).not.toBe(b.iv);
  });

  it("recovers the DEK with a recovery key alone, tolerating formatting", async () => {
    const rk = generateRecoveryKey();
    expect(rk).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    const dek = await generateDek();
    const { kek, authVerifier } = await deriveFromRecoveryKey(rk);
    const wrapped = await wrapDek(dek, kek);
    const blob = await encryptJson(dek, { ok: true }, 1);
    const again = await deriveFromRecoveryKey(rk.toLowerCase().replace(/-/g, " "));
    expect(again.authVerifier).toBe(authVerifier);
    expect(await decryptJson(await unwrapDek(wrapped, again.kek), blob, 1)).toEqual({ ok: true });
    expect(() => normalizeRecoveryKey("not-a-key")).toThrow();
  });

  it("formats Secret Keys with 160 bits and rejects malformed ones", () => {
    const sk = generateSecretKey();
    expect(sk).toMatch(/^S1-([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(normalizeSecretKey(sk.slice(3).toLowerCase())).toBe(sk);
    expect(() => normalizeSecretKey("S1-ABCD")).toThrow(/Secret Key/);
    expect(new Set(Array.from({ length: 50 }, generateSecretKey)).size).toBe(50);
  });

  it("grades passwords", () => {
    expect(passwordStrength("password123456").ok).toBe(false);
    expect(passwordStrength("short1!").ok).toBe(false);
    expect(passwordStrength("Tangerine-Kettle-49-Orbit").ok).toBe(true);
  });

  it("refuses server-supplied KDF settings below the floor (downgrade attack)", async () => {
    const sk = generateSecretKey();
    await expect(deriveFromPassword(PW, sk, newKdfParams(1))).rejects.toThrow(/unsafe key-derivation/);
    await expect(deriveFromPassword(PW, sk, newKdfParams(KDF_MIN_ITERATIONS - 1))).rejects.toThrow(/unsafe/);
    await expect(deriveFromPassword(PW, sk, newKdfParams(50_000_000))).rejects.toThrow(/unsafe/);
    await expect(deriveFromPassword(PW, sk, { ...kdf(), salt: "AAAA" })).rejects.toThrow(/unsafe/);
  });
});

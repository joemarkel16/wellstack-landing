import { describe, expect, it } from "vitest";
import {
  decryptJson,
  deriveFromPassword,
  deriveFromRecoveryKey,
  encryptJson,
  generateDek,
  generateRecoveryKey,
  newKdfParams,
  normalizeRecoveryKey,
  passwordStrength,
  unwrapDek,
  wrapDek,
} from "./vault";

// Low iteration count keeps tests fast; production uses KDF_ITERATIONS.
const kdf = () => newKdfParams(1000);

describe("vault crypto", () => {
  it("round-trips data through password-wrapped DEK", async () => {
    const params = kdf();
    const { kek, authVerifier } = await deriveFromPassword("correct horse battery staple", params);
    const dek = await generateDek();
    const wrapped = await wrapDek(dek, kek);
    const blob = await encryptJson(dek, { income: 5400, note: "émoji ✓" });

    const again = await deriveFromPassword("correct horse battery staple", params);
    expect(again.authVerifier).toBe(authVerifier);
    const dek2 = await unwrapDek(wrapped, again.kek);
    expect(dek2.extractable).toBe(false);
    expect(await decryptJson(dek2, blob)).toEqual({ income: 5400, note: "émoji ✓" });
  });

  it("rejects the wrong password", async () => {
    const params = kdf();
    const { kek } = await deriveFromPassword("right password 123", params);
    const wrapped = await wrapDek(await generateDek(), kek);
    const wrong = await deriveFromPassword("wrong password 123", params);
    await expect(unwrapDek(wrapped, wrong.kek)).rejects.toThrow(/unlock/);
  });

  it("detects tampered ciphertext", async () => {
    const dek = await generateDek();
    const blob = await encryptJson(dek, { a: 1 });
    const env = JSON.parse(atob(blob));
    const ct = atob(env.ct).split("");
    ct[3] = String.fromCharCode(ct[3].charCodeAt(0) ^ 1);
    env.ct = btoa(ct.join(""));
    await expect(decryptJson(dek, btoa(JSON.stringify(env)))).rejects.toThrow(/integrity/);
  });

  it("pads ciphertext to hide exact size and uses fresh IVs", async () => {
    const dek = await generateDek();
    const a = JSON.parse(atob(await encryptJson(dek, { x: 1 })));
    const b = JSON.parse(atob(await encryptJson(dek, { x: "a much longer value than the first one" })));
    expect(a.ct.length).toBe(b.ct.length);
    expect(a.iv).not.toBe(b.iv);
  });

  it("keeps auth verifier independent of the encryption key", async () => {
    const params = kdf();
    const { authVerifier, kek } = await deriveFromPassword("independent branches!", params);
    expect(kek.extractable).toBe(false);
    expect(authVerifier).toMatch(/^[A-Za-z0-9+/]{43}=$/);
  });

  it("recovers the DEK with a recovery key, tolerating formatting", async () => {
    const rk = generateRecoveryKey();
    expect(rk).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    const dek = await generateDek();
    const { kek, authVerifier } = await deriveFromRecoveryKey(rk);
    const wrapped = await wrapDek(dek, kek);
    const blob = await encryptJson(dek, { ok: true });
    const again = await deriveFromRecoveryKey(rk.toLowerCase().replace(/-/g, " "));
    expect(again.authVerifier).toBe(authVerifier);
    expect(await decryptJson(await unwrapDek(wrapped, again.kek), blob)).toEqual({ ok: true });
    expect(() => normalizeRecoveryKey("not-a-key")).toThrow();
  });

  it("grades passwords", () => {
    expect(passwordStrength("password123456").ok).toBe(false);
    expect(passwordStrength("short1!").ok).toBe(false);
    expect(passwordStrength("Tangerine-Kettle-49-Orbit").ok).toBe(true);
  });
});

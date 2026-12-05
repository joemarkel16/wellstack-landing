/**
 * Known-answer tests against official vectors. These check that the WebCrypto
 * primitives WellStack relies on are used correctly (parameter order, encodings,
 * tag handling), independent of our own round-trip tests.
 * Fixtures: client/test-vectors/crypto.json, built by scripts/gen-fixtures.py.
 */
import { describe, expect, it } from "vitest";
import vectors from "../../test-vectors/crypto.json";

const hex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map((b) => parseInt(b, 16)));
const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const subtle = globalThis.crypto.subtle;

describe("HKDF-SHA256 — RFC 5869 Appendix A", () => {
  it.each(vectors.hkdfSha256.map((v, i) => [i + 1, v] as const))("test case %i", async (_i, v) => {
    const key = await subtle.importKey("raw", hex(v.ikm), "HKDF", false, ["deriveBits"]);
    const okm = await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: hex(v.salt), info: hex(v.info) }, key, v.length * 8);
    expect(toHex(okm)).toBe(v.okm);
  });
});

async function pbkdf2(hash: string, v: { password: string; salt: string; iterations: number; length: number }) {
  const key = await subtle.importKey("raw", hex(v.password), "PBKDF2", false, ["deriveBits"]);
  return toHex(await subtle.deriveBits({ name: "PBKDF2", hash, salt: hex(v.salt), iterations: v.iterations }, key, v.length * 8));
}

describe("PBKDF2", () => {
  it.each(vectors.pbkdf2Sha1.map((v) => [v.iterations, v.length, v] as const))("RFC 6070 SHA-1, c=%i, dkLen=%i", async (_c, _l, v) => {
    expect(await pbkdf2("SHA-1", v)).toBe(v.dk);
  });
  it.each(vectors.pbkdf2Sha256.map((v) => [v.iterations, v] as const))("RFC 7914 §11 SHA-256, c=%i", async (_c, v) => {
    expect(await pbkdf2("SHA-256", v)).toBe(v.dk);
  });
  it("matches Python hashlib on random SHA-256 inputs (incl. non-ASCII)", async () => {
    for (const v of vectors.pbkdf2Sha256Differential) expect(await pbkdf2("SHA-256", v)).toBe(v.dk);
  });
});

describe("AES-256-GCM — NIST CAVP, 96-bit IV", () => {
  const importKey = (k: string) => subtle.importKey("raw", hex(k), "AES-GCM", false, ["encrypt", "decrypt"]);

  it(`encrypts ${vectors.gcmEncrypt.length} vectors to the expected ciphertext and tag`, async () => {
    for (const v of vectors.gcmEncrypt) {
      const out = await subtle.encrypt(
        { name: "AES-GCM", iv: hex(v.iv), additionalData: hex(v.aad), tagLength: v.tagLength },
        await importKey(v.key),
        hex(v.pt),
      );
      expect(toHex(out)).toBe(v.ct + v.tag);
    }
  });

  it(`decrypts valid vectors and rejects all ${vectors.gcmDecrypt.filter((v) => v.fail).length} tampered ones`, async () => {
    for (const v of vectors.gcmDecrypt) {
      const run = subtle.decrypt(
        { name: "AES-GCM", iv: hex(v.iv), additionalData: hex(v.aad), tagLength: v.tagLength },
        await importKey(v.key),
        hex(v.ct + v.tag),
      );
      if (v.fail) await expect(run).rejects.toBeDefined();
      else expect(toHex(await run)).toBe(v.pt);
    }
  });
});

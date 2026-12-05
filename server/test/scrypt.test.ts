import { scrypt } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const { vectors } = JSON.parse(readFileSync(new URL("./scrypt-vectors.json", import.meta.url), "utf8")) as {
  vectors: { password: string; salt: string; N: number; r: number; p: number; length: number; dk: string }[];
};

// The server re-hashes every login verifier with Node's scrypt; check that primitive
// against the RFC's known answers before trusting its parameters.
describe("scrypt — RFC 7914 §12", () => {
  it.each(vectors.map((v) => [v.N, v.r, v.p, v] as const))("N=%i r=%i p=%i", async (_n, _r, _p, v) => {
    const dk = await new Promise<Buffer>((res, rej) =>
      scrypt(v.password, v.salt, v.length, { N: v.N, r: v.r, p: v.p, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))),
    );
    expect(dk.toString("hex")).toBe(v.dk);
  });
});

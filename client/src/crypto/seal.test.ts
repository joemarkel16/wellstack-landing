import { describe, expect, it } from "vitest";
import { sealJson } from "../../../server/src/seal";
import { generateSealKey, openSealed, sealTo, unwrapSealKey } from "./seal";
import { generateDek } from "./vault";

describe("sealed sync", () => {
  it("opens what the server sealed, with the same context only", async () => {
    const dek = await generateDek();
    const { key } = await generateSealKey(dek);
    const blob = await sealJson(key.publicKey, { hello: "world" }, "u|l|s");
    expect(await openSealed(key, blob, "u|l|s")).toEqual({ hello: "world" });
    await expect(openSealed(key, blob, "u|l|other")).rejects.toThrow(/integrity/);
  });
  it("round-trips through the wrapped private key, and only under the right DEK", async () => {
    const dek = await generateDek();
    const { key, wrappedPrivateKey } = await generateSealKey(dek);
    const again = await unwrapSealKey(dek, key.publicKey, wrappedPrivateKey);
    const blob = await sealTo(key.publicKey, [1, 2, 3], "c");
    expect(await openSealed(again, blob, "c")).toEqual([1, 2, 3]);
    await expect(unwrapSealKey(await generateDek(), key.publicKey, wrappedPrivateKey)).rejects.toThrow(/unlock/);
  });
  it("rejects a tampered blob and a blob sealed to someone else", async () => {
    const dek = await generateDek();
    const { key } = await generateSealKey(dek);
    const { key: other } = await generateSealKey(dek);
    const blob = await sealTo(key.publicKey, "x", "c");
    const ct = Uint8Array.from(atob(blob.ct), (c) => c.charCodeAt(0));
    ct[0] ^= 1;
    const tampered = { ...blob, ct: btoa(String.fromCharCode(...ct)) };
    await expect(openSealed(key, tampered, "c")).rejects.toThrow();
    await expect(openSealed(other, blob, "c")).rejects.toThrow();
  });
});

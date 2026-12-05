import { fromB64, randomBytes, toB64 } from "./vault";

/**
 * The user's sealing key for synced account data (PROTOCOL §12). The server seals each sync
 * to the public half; only this device, holding the vault DEK, can open it.
 *
 *   open: z = ECDH(recipient.private, epk)
 *         k = HKDF-SHA256(ikm = z, salt = epk ‖ recipient.pub, info = "owed/v1/seal")
 *         pt = AES-256-GCM-Decrypt(k, iv, ct, aad = "owed/v1/seal|" ‖ context)
 *
 * The private key is stored only wrapped under the DEK, with its own AAD label, so the server
 * keeps it for the user's other devices without being able to use it.
 */

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
const KEY_AAD = te.encode("owed/v1/sealkey");

export interface Sealed {
  v: 1;
  epk: string;
  iv: string;
  ct: string;
}

export interface SealKey {
  publicKey: string; // raw P-256 point, base64
  privateKey: CryptoKey;
}

export async function generateSealKey(dek: CryptoKey): Promise<{ key: SealKey; wrappedPrivateKey: string }> {
  const pair = (await subtle().generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
  const publicKey = toB64(await subtle().exportKey("raw", pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle().exportKey("pkcs8", pair.privateKey));
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: KEY_AAD }, dek, pkcs8);
  pkcs8.fill(0);
  const wrappedPrivateKey = btoa(JSON.stringify({ v: 1, iv: toB64(iv), ct: toB64(ct) }));
  // Re-import as non-extractable for this session.
  const privateKey = await unwrapSealKeyRaw(dek, wrappedPrivateKey);
  return { key: { publicKey, privateKey }, wrappedPrivateKey };
}

async function unwrapSealKeyRaw(dek: CryptoKey, wrapped: string): Promise<CryptoKey> {
  const e = JSON.parse(atob(wrapped)) as { v: number; iv: string; ct: string };
  if (e.v !== 1) throw new Error("Unknown sealing key format");
  const pkcs8 = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: KEY_AAD }, dek, fromB64(e.ct)));
  try {
    return await subtle().importKey("pkcs8", pkcs8, EC, false, ["deriveBits"]);
  } finally {
    pkcs8.fill(0);
  }
}

export async function unwrapSealKey(dek: CryptoKey, publicKey: string, wrappedPrivateKey: string): Promise<SealKey> {
  try {
    return { publicKey, privateKey: await unwrapSealKeyRaw(dek, wrappedPrivateKey) };
  } catch {
    throw new Error("Could not unlock your account-sync key.");
  }
}

async function blobKey(privateKey: CryptoKey, recipientPublic: Uint8Array<ArrayBuffer>, epkRaw: Uint8Array<ArrayBuffer>) {
  const epk = await subtle().importKey("raw", epkRaw, EC, false, []);
  const z = await subtle().deriveBits({ name: "ECDH", public: epk }, privateKey, 256);
  const ikm = await subtle().importKey("raw", z, "HKDF", false, ["deriveKey"]);
  const salt = new Uint8Array(epkRaw.length + recipientPublic.length);
  salt.set(epkRaw);
  salt.set(recipientPublic, epkRaw.length);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: te.encode("owed/v1/seal") }, ikm, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function openSealed<T>(key: SealKey, sealed: Sealed, context: string): Promise<T> {
  if (sealed.v !== 1) throw new Error("Unknown sealed format");
  try {
    const k = await blobKey(key.privateKey, fromB64(key.publicKey), fromB64(sealed.epk));
    const pt = await subtle().decrypt(
      { name: "AES-GCM", iv: fromB64(sealed.iv), additionalData: te.encode(`owed/v1/seal|${context}`) },
      k,
      fromB64(sealed.ct),
    );
    return JSON.parse(td.decode(pt)) as T;
  } catch {
    throw new Error("Synced data failed its integrity check.");
  }
}

/** Client-side sealing, the mirror of the server's; used in tests and for interoperability checks. */
export async function sealTo(recipientPublic: string, value: unknown, context: string): Promise<Sealed> {
  const recipientRaw = fromB64(recipientPublic);
  const recipient = await subtle().importKey("raw", recipientRaw, EC, false, []);
  const eph = (await subtle().generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
  const epkRaw = new Uint8Array(await subtle().exportKey("raw", eph.publicKey));
  const z = await subtle().deriveBits({ name: "ECDH", public: recipient }, eph.privateKey, 256);
  const ikm = await subtle().importKey("raw", z, "HKDF", false, ["deriveKey"]);
  const salt = new Uint8Array(epkRaw.length + recipientRaw.length);
  salt.set(epkRaw);
  salt.set(recipientRaw, epkRaw.length);
  const k = await subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: te.encode("owed/v1/seal") }, ikm, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
  ]);
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: te.encode(`owed/v1/seal|${context}`) }, k, te.encode(JSON.stringify(value)));
  return { v: 1, epk: toB64(epkRaw), iv: toB64(iv), ct: toB64(ct) };
}

/**
 * Sealing synced account data to a user's public key (PRODUCT_SPEC §5, PROTOCOL §12).
 *
 *   recipient: P-256 key pair made on the user's device; the private key never leaves it
 *              unwrapped (it is stored wrapped under the vault DEK).
 *   seal:      eph = new P-256 key pair
 *              z   = ECDH(eph.private, recipient.public)                       (32 bytes)
 *              k   = HKDF-SHA256(ikm = z, salt = eph.pub ‖ recipient.pub,
 *                                info = "owed/v1/seal")                         (AES-256)
 *              ct  = AES-256-GCM(k, iv = random 96 bits, aad = "owed/v1/seal|" ‖ context)
 *   output:    { v: 1, epk, iv, ct } (base64), plus the context it was bound to.
 *
 * A fresh ephemeral key per message gives each sealed blob its own key, so one leaked
 * blob key says nothing about another. The server can seal but never open: it keeps no
 * ephemeral private key and never sees the recipient's private key.
 */

const te = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const b64 = (u: ArrayBuffer | Uint8Array) => Buffer.from(u instanceof Uint8Array ? u : new Uint8Array(u)).toString("base64");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

export interface Sealed {
  v: 1;
  epk: string;
  iv: string;
  ct: string;
}

const EC = { name: "ECDH", namedCurve: "P-256" } as const;

/** Raw uncompressed P-256 public key, 65 bytes, base64. */
export function isP256PublicKey(rawB64: string): boolean {
  const raw = unb64(rawB64);
  return raw.length === 65 && raw[0] === 4;
}

export async function seal(recipientPublicRaw: string, plaintext: Uint8Array<ArrayBuffer>, context: string): Promise<Sealed> {
  const recipientRaw = unb64(recipientPublicRaw);
  const recipient = await subtle().importKey("raw", recipientRaw, EC, false, []);
  const eph = (await subtle().generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
  const ephRaw = new Uint8Array(await subtle().exportKey("raw", eph.publicKey));
  const z = await subtle().deriveBits({ name: "ECDH", public: recipient }, eph.privateKey, 256);
  const ikm = await subtle().importKey("raw", z, "HKDF", false, ["deriveKey"]);
  const salt = new Uint8Array(ephRaw.length + recipientRaw.length);
  salt.set(ephRaw);
  salt.set(recipientRaw, ephRaw.length);
  const key = await subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: te.encode("owed/v1/seal") },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: te.encode(`owed/v1/seal|${context}`) }, key, plaintext);
  return { v: 1, epk: b64(ephRaw), iv: b64(iv), ct: b64(ct) };
}

export async function sealJson(recipientPublicRaw: string, value: unknown, context: string): Promise<Sealed> {
  return seal(recipientPublicRaw, te.encode(JSON.stringify(value)), context);
}

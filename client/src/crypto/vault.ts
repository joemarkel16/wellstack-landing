/**
 * WellStack client-side cryptography (WebCrypto only, no dependencies).
 *
 * Key hierarchy
 *   password ──PBKDF2-SHA256 (600k, per-user salt)──▶ root (HKDF key, never leaves memory)
 *     root ──HKDF "wellstack/v1/auth"──▶ authVerifier   (sent to server, which stores scrypt(verifier))
 *     root ──HKDF "wellstack/v1/kek" ──▶ KEK (AES-256-GCM, non-extractable)
 *   DEK (random AES-256-GCM) ──wrapped by KEK──▶ wrappedDek (stored on server)
 *   DEK ──wrapped by recovery KEK──▶ recovery.wrappedDek
 *   vault JSON ──AES-256-GCM(DEK, random 96-bit IV, AAD)──▶ ciphertext (stored on server)
 *
 * The server sees the verifier and ciphertext only. Because auth and encryption
 * keys come from independent HKDF branches, the verifier reveals nothing about the KEK.
 */

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const KDF_ITERATIONS = 600_000;
const VAULT_AAD = te.encode("wellstack/v1/vault");
const DEK_AAD = te.encode("wellstack/v1/dek");
const PAD_BLOCK = 1024;

export interface KdfParams {
  alg: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
}

export interface DerivedKeys {
  authVerifier: string;
  kek: CryptoKey;
}

// ---------- encoding helpers ----------

export function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const randomBytes = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

// ---------- key derivation ----------

export function newKdfParams(iterations = KDF_ITERATIONS): KdfParams {
  return { alg: "PBKDF2-SHA256", iterations, salt: toB64(randomBytes(16)) };
}

async function hkdfRootFromBits(bits: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  return subtle().importKey("raw", bits, "HKDF", false, ["deriveBits", "deriveKey"]);
}

async function branch(root: CryptoKey, label: string): Promise<DerivedKeys> {
  const params = (info: string): HkdfParams => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(info) });
  const auth = await subtle().deriveBits(params(`wellstack/v1/${label}auth`), root, 256);
  const kek = await subtle().deriveKey(params(`wellstack/v1/${label}kek`), root, { name: "AES-GCM", length: 256 }, false, [
    "wrapKey",
    "unwrapKey",
  ]);
  return { authVerifier: toB64(auth), kek };
}

/** Derive the auth verifier and key-encryption key from a password. Slow by design. */
export async function deriveFromPassword(password: string, kdf: KdfParams): Promise<DerivedKeys> {
  if (kdf.alg !== "PBKDF2-SHA256") throw new Error("Unsupported KDF");
  const pw = await subtle().importKey("raw", te.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(kdf.salt), iterations: kdf.iterations }, pw, 256);
  return branch(await hkdfRootFromBits(bits), "");
}

// ---------- recovery key ----------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A 160-bit recovery key rendered as 8 groups of 4 Crockford base32 characters. */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{4}/g)!.join("-");
}

export function normalizeRecoveryKey(input: string): string {
  const clean = input.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (clean.length !== 32 || [...clean].some((c) => !CROCKFORD.includes(c))) throw new Error("That recovery key is not valid.");
  return clean.match(/.{4}/g)!.join("-");
}

/** Recovery keys are high-entropy, so a fast HKDF (no PBKDF2 stretching) is appropriate. */
export async function deriveFromRecoveryKey(recoveryKey: string): Promise<DerivedKeys> {
  const material = te.encode(normalizeRecoveryKey(recoveryKey));
  return branch(await hkdfRootFromBits(material), "recovery/");
}

// ---------- data-encryption key ----------

export async function generateDek(): Promise<CryptoKey> {
  // Extractable only so it can be wrapped once; callers keep the unwrapped,
  // non-extractable copy returned by unwrapDek for the session.
  return subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

interface Envelope {
  v: 1;
  iv: string;
  ct: string;
}

const pack = (e: Envelope) => btoa(JSON.stringify(e));
function unpack(s: string): Envelope {
  const e = JSON.parse(atob(s)) as Envelope;
  if (e.v !== 1 || typeof e.iv !== "string" || typeof e.ct !== "string") throw new Error("Unknown envelope format");
  return e;
}

export async function wrapDek(dek: CryptoKey, kek: CryptoKey): Promise<string> {
  const iv = randomBytes(12);
  const ct = await subtle().wrapKey("raw", dek, kek, { name: "AES-GCM", iv, additionalData: DEK_AAD });
  return pack({ v: 1, iv: toB64(iv), ct: toB64(ct) });
}

export async function unwrapDek(wrapped: string, kek: CryptoKey, extractable = false): Promise<CryptoKey> {
  const e = unpack(wrapped);
  try {
    return await subtle().unwrapKey(
      "raw",
      fromB64(e.ct),
      kek,
      { name: "AES-GCM", iv: fromB64(e.iv), additionalData: DEK_AAD },
      { name: "AES-GCM", length: 256 },
      extractable,
      ["encrypt", "decrypt"],
    );
  } catch {
    throw new Error("Could not unlock your encryption key.");
  }
}

// ---------- vault encryption ----------

/**
 * Encrypt a JSON value. Plaintext is padded with trailing whitespace to a
 * multiple of 1 KiB so ciphertext length leaks only coarse size information.
 */
export async function encryptJson(dek: CryptoKey, value: unknown): Promise<string> {
  const json = JSON.stringify(value);
  const padded = json + " ".repeat((PAD_BLOCK - (json.length % PAD_BLOCK)) % PAD_BLOCK);
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: VAULT_AAD }, dek, te.encode(padded));
  return pack({ v: 1, iv: toB64(iv), ct: toB64(ct) });
}

export async function decryptJson<T>(dek: CryptoKey, blob: string): Promise<T> {
  const e = unpack(blob);
  let pt: ArrayBuffer;
  try {
    pt = await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: VAULT_AAD }, dek, fromB64(e.ct));
  } catch {
    throw new Error("Vault failed integrity check — it may have been tampered with.");
  }
  return JSON.parse(td.decode(pt)) as T;
}

// ---------- password guidance ----------

const COMMON = ["password", "123456", "qwerty", "letmein", "welcome", "iloveyou", "admin", "monkey", "dragon", "money", "finance"];

/** Rough strength estimate (bits) with an explicit floor for very common patterns. */
export function passwordStrength(pw: string): { bits: number; label: "weak" | "fair" | "strong" | "excellent"; ok: boolean } {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
  const unique = new Set(pw).size;
  let bits = Math.round(Math.min(pw.length, unique * 1.5) * Math.log2(Math.max(pool, 1)));
  if (COMMON.some((c) => pw.toLowerCase().includes(c))) bits = Math.min(bits, 30);
  const label = bits < 50 ? "weak" : bits < 70 ? "fair" : bits < 90 ? "strong" : "excellent";
  return { bits, label, ok: pw.length >= 12 && bits >= 50 };
}

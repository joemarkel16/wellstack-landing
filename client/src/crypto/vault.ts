/**
 * WellStack client-side cryptography (WebCrypto only, no dependencies).
 *
 * Protocol v2 — full specification in docs/PROTOCOL.md.
 *
 *   P  = PBKDF2-HMAC-SHA256(NFKC(password), salt, 600k)            (32 bytes)
 *   SK = Secret Key, 160 random bits kept on the user's devices    (never sent to server)
 *   root = HKDF-Extract(salt, P ‖ SK)                               ("two-secret key derivation")
 *     root ─HKDF-Expand "wellstack/v2/auth"─▶ authVerifier  (server stores scrypt(verifier))
 *     root ─HKDF-Expand "wellstack/v2/kek" ─▶ KEK (AES-256-GCM, non-extractable)
 *   DEK (random AES-256) ─wrapped by KEK─▶ wrappedDek (server)
 *   DEK ─wrapped by recovery KEK─▶ recovery.wrappedDek (server)
 *   vault JSON ─AES-256-GCM(DEK, random 96-bit IV, AAD = label ‖ version)─▶ ciphertext (server)
 *
 * Nothing the server stores is enough to test a password guess: every
 * password-derived value also depends on SK (cf. 1Password white paper §4.1.3).
 */

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const KDF_ITERATIONS = 600_000;
export const KDF_ALG = "PBKDF2-SHA256+SK" as const;
/**
 * Bounds the client enforces on server-supplied KDF parameters, so a malicious
 * or compromised server can't downgrade the stretching (or stall the device).
 * Floor = the server's own registration minimum; SP 800-132 §5.1 for the salt.
 */
export const KDF_MIN_ITERATIONS = 600_000;
export const KDF_MAX_ITERATIONS = 10_000_000;
const vaultAad = (version: number) => te.encode(`wellstack/v2/vault|${version}`);
const DEK_AAD = te.encode("wellstack/v2/dek");
const PAD_BLOCK = 1024;

export interface KdfParams {
  alg: typeof KDF_ALG;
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
  // SP 800-132 §5.1: at least 128 random bits of salt.
  return { alg: KDF_ALG, iterations, salt: toB64(randomBytes(16)) };
}

async function hkdfRoot(ikm: Uint8Array<ArrayBuffer>) {
  return subtle().importKey("raw", ikm, "HKDF", false, ["deriveBits", "deriveKey"]);
}

async function branch(root: CryptoKey, label: string, salt: Uint8Array<ArrayBuffer>): Promise<DerivedKeys> {
  const params = (info: string): HkdfParams => ({ name: "HKDF", hash: "SHA-256", salt, info: te.encode(info) });
  const auth = await subtle().deriveBits(params(`wellstack/v2/${label}auth`), root, 256);
  const kek = await subtle().deriveKey(params(`wellstack/v2/${label}kek`), root, { name: "AES-GCM", length: 256 }, false, [
    "wrapKey",
    "unwrapKey",
  ]);
  return { authVerifier: toB64(auth), kek };
}

/** PBKDF2-HMAC-SHA256 — exposed for test vectors and benchmarking. */
export async function pbkdf2Sha256(password: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, iterations: number, bytes = 32) {
  const pw = await subtle().importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, pw, bytes * 8));
}

/**
 * Two-secret key derivation: derive the auth verifier and KEK from the password
 * AND the Secret Key. Slow by design (PBKDF2), and uncrackable from server data
 * alone because SK contributes 160 bits the server never sees.
 */
export async function deriveFromPassword(password: string, secretKey: string, kdf: KdfParams): Promise<DerivedKeys> {
  if (kdf.alg !== KDF_ALG) throw new Error("Unsupported key-derivation scheme");
  if (!Number.isInteger(kdf.iterations) || kdf.iterations < KDF_MIN_ITERATIONS || kdf.iterations > KDF_MAX_ITERATIONS) {
    throw new Error("The server sent unsafe key-derivation settings. Not signing in.");
  }
  const salt = fromB64(kdf.salt);
  if (salt.length < 16) throw new Error("The server sent unsafe key-derivation settings. Not signing in.");
  const p = await pbkdf2Sha256(te.encode(password.normalize("NFKC")), salt, kdf.iterations);
  const sk = secretKeyBytes(secretKey);
  const ikm = new Uint8Array(p.length + sk.length);
  ikm.set(p);
  ikm.set(sk, p.length);
  const keys = await branch(await hkdfRoot(ikm), "", salt);
  ikm.fill(0);
  p.fill(0);
  return keys;
}

// ---------- high-entropy keys: Secret Key and recovery key ----------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

function unbase32(s: string): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of s) {
    value = ((value << 5) | CROCKFORD.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** Uppercase, drop separators, and map the look-alikes Crockford base32 allows. */
function cleanBase32(input: string) {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

/** A 160-bit recovery key: 8 groups of 4 Crockford base32 characters. */
export function generateRecoveryKey(): string {
  return base32(randomBytes(20)).match(/.{4}/g)!.join("-");
}

export function normalizeRecoveryKey(input: string): string {
  const clean = cleanBase32(input);
  if (clean.length !== 32 || [...clean].some((c) => !CROCKFORD.includes(c))) throw new Error("That recovery key is not valid.");
  return clean.match(/.{4}/g)!.join("-");
}

/** Recovery keys are high-entropy, so a fast HKDF (no PBKDF2 stretching) is appropriate. */
export async function deriveFromRecoveryKey(recoveryKey: string): Promise<DerivedKeys> {
  const material = unbase32(normalizeRecoveryKey(recoveryKey).replace(/-/g, ""));
  return branch(await hkdfRoot(material), "recovery/", new Uint8Array(32));
}

/** A 160-bit Secret Key, "S1-" + 8 groups of 4 characters. Lives on the user's devices only. */
export function generateSecretKey(): string {
  return "S1-" + base32(randomBytes(20)).match(/.{4}/g)!.join("-");
}

export function normalizeSecretKey(input: string): string {
  const clean = cleanBase32(input).replace(/^S1/, "");
  if (clean.length !== 32 || [...clean].some((c) => !CROCKFORD.includes(c))) throw new Error("That Secret Key is not valid.");
  return "S1-" + clean.match(/.{4}/g)!.join("-");
}

function secretKeyBytes(secretKey: string) {
  return unbase32(normalizeSecretKey(secretKey).slice(3).replace(/-/g, ""));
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
 * Encrypt a JSON value as vault `version`. The version is bound into the AAD,
 * so the server cannot relabel an old ciphertext as a newer version. Plaintext
 * is padded with trailing whitespace to a multiple of 1 KiB so ciphertext length
 * leaks only coarse size information. Random 96-bit IVs: SP 800-38D §8.2.2,
 * subject to the 2^32-invocations-per-key limit of §8.3.
 */
export async function encryptJson(dek: CryptoKey, value: unknown, version: number): Promise<string> {
  const json = JSON.stringify(value);
  const padded = json + " ".repeat((PAD_BLOCK - (json.length % PAD_BLOCK)) % PAD_BLOCK);
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: vaultAad(version) }, dek, te.encode(padded));
  return pack({ v: 1, iv: toB64(iv), ct: toB64(ct) });
}

export async function decryptJson<T>(dek: CryptoKey, blob: string, version: number): Promise<T> {
  const e = unpack(blob);
  let pt: ArrayBuffer;
  try {
    pt = await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: vaultAad(version) }, dek, fromB64(e.ct));
  } catch {
    throw new Error("Vault failed its integrity check — it may have been tampered with or rolled back.");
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

import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";

const scrypt = promisify(scryptCb) as (pw: Buffer, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT_OPTS = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const b64 = (buf: Buffer | Uint8Array) => Buffer.from(buf).toString("base64");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("base64");

/** Hash a client-derived verifier for storage. The verifier is never stored. */
export async function hashVerifier(verifier: string, salt = randomBytes(16)) {
  const hash = await scrypt(Buffer.from(verifier, "base64"), salt, 32, SCRYPT_OPTS);
  return { hash: b64(hash), salt: b64(salt) };
}

export async function checkVerifier(verifier: string, stored: { hash: string; salt: string }) {
  const actual = await scrypt(Buffer.from(verifier, "base64"), Buffer.from(stored.salt, "base64"), 32, SCRYPT_OPTS);
  const expected = Buffer.from(stored.hash, "base64");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Deterministic decoy salt for usernames that don't exist, so the pre-login
 * parameters endpoint can't be used to enumerate accounts.
 */
export function decoySalt(secret: Buffer, username: string) {
  return b64(createHmac("sha256", secret).update(username.toLowerCase()).digest().subarray(0, 16));
}

/** Strict security headers. The SPA needs nothing beyond its own origin. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  next();
}

/** Fixed-window limiter for failed authentication attempts, keyed by IP and by account. */
export class AttemptLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private max: number, private windowMs: number) {}

  blocked(key: string, now = Date.now()) {
    const h = this.hits.get(key);
    return !!h && h.resetAt > now && h.count >= this.max;
  }
  fail(key: string, now = Date.now()) {
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    else h.count++;
  }
  reset(key: string) {
    this.hits.delete(key);
  }
}

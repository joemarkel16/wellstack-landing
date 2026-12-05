import { randomToken, sha256 } from "./security.js";

export type SessionKind = "full" | "recovery";

interface Session {
  userId: string;
  kind: SessionKind;
  createdAt: number;
  lastSeen: number;
}

/**
 * Opaque bearer-token sessions held in memory. Only a SHA-256 of each token is
 * kept, tokens expire after idle and absolute timeouts, and a server restart
 * logs everyone out (acceptable: the client re-derives keys at login anyway).
 */
export class SessionManager {
  private sessions = new Map<string, Session>();

  constructor(
    private idleMs = 15 * 60_000,
    private absoluteMs = 8 * 60 * 60_000,
    private recoveryMs = 10 * 60_000,
  ) {}

  create(userId: string, kind: SessionKind = "full", now = Date.now()) {
    const token = randomToken();
    this.sessions.set(sha256(token), { userId, kind, createdAt: now, lastSeen: now });
    return token;
  }

  verify(token: string, now = Date.now()): { userId: string; kind: SessionKind } | undefined {
    const key = sha256(token);
    const s = this.sessions.get(key);
    if (!s) return undefined;
    const maxAge = s.kind === "recovery" ? this.recoveryMs : this.absoluteMs;
    if (now - s.lastSeen > this.idleMs || now - s.createdAt > maxAge) {
      this.sessions.delete(key);
      return undefined;
    }
    s.lastSeen = now;
    return { userId: s.userId, kind: s.kind };
  }

  revoke(token: string) {
    this.sessions.delete(sha256(token));
  }

  revokeAllFor(userId: string) {
    for (const [k, s] of this.sessions) if (s.userId === userId) this.sessions.delete(k);
  }
}

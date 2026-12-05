import type { KdfParams } from "./crypto/vault";
import type { Sealed } from "./crypto/seal";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public body?: unknown) {
    super(message);
  }
}

export interface VaultView {
  version: number;
  blob: string | null;
  updatedAt: string;
}

let token: string | null = null;
export const setToken = (t: string | null) => {
  token = t;
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "omit",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach Owed. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback: Record<number, string> = { 401: "Your session has ended. Please sign in again.", 429: "Too many attempts. Try again later." };
    throw new ApiError(res.status, data.error ?? "ERROR", data.message ?? fallback[res.status] ?? "Something went wrong.", data);
  }
  return data as T;
}

export const api = {
  params: (username: string) => call<{ kdf: KdfParams }>("POST", "/auth/params", { username }),
  register: (body: {
    username: string;
    kdf: KdfParams;
    authVerifier: string;
    wrappedDek: string;
    recovery: { verifier: string; wrappedDek: string };
    vault: string;
  }) => call<{ token: string; username: string; vault: VaultView }>("POST", "/auth/register", body),
  login: (username: string, authVerifier: string) =>
    call<{ token: string; username: string; wrappedDek: string; vault: VaultView }>("POST", "/auth/login", { username, authVerifier }),
  recover: (username: string, recoveryVerifier: string) =>
    call<{ token: string; username: string; recoveryWrappedDek: string }>("POST", "/auth/recover", { username, recoveryVerifier }),
  logout: () => call<void>("POST", "/auth/logout"),
  getVault: () => call<VaultView>("GET", "/vault"),
  putVault: (expectedVersion: number, blob: string) => call<VaultView>("PUT", "/vault", { expectedVersion, blob }),
  account: () => call<{ username: string; createdAt: string; kdf: { alg: string; iterations: number } }>("GET", "/account"),
  changeCredentials: (body: {
    currentAuthVerifier?: string;
    kdf: KdfParams;
    authVerifier: string;
    wrappedDek: string;
    recovery?: { verifier: string; wrappedDek: string };
  }) => call<{ token: string }>("PUT", "/account/credentials", body),
  deleteAccount: (authVerifier: string) => call<void>("DELETE", "/account", { authVerifier }),

  // Account linking (PROTOCOL §12). Read-only; synced data arrives sealed to this device's key.
  getSealKey: () => call<{ sealKey: { publicKey: string; wrappedPrivateKey: string } | null }>("GET", "/link/key"),
  putSealKey: (publicKey: string, wrappedPrivateKey: string) => call<void>("PUT", "/link/key", { publicKey, wrappedPrivateKey }),
  institutions: () => call<{ provider: string; institutions: Institution[] }>("GET", "/link/institutions"),
  links: () => call<{ links: LinkView[] }>("GET", "/links"),
  exchange: (publicToken: string) => call<{ link: LinkView }>("POST", "/link/exchange", { publicToken }),
  syncLink: (id: string) => call<{ link: LinkView; skipped?: boolean }>("POST", `/link/${encodeURIComponent(id)}/sync`),
  unlink: (id: string) => call<void>("DELETE", `/link/${encodeURIComponent(id)}`),
  setTransactions: (id: string, enabled: boolean) => call<{ link: LinkView }>("PUT", `/link/${encodeURIComponent(id)}/transactions`, { enabled }),
  pendingSync: () => call<{ sealed: { id: string; linkId: string; createdAt: string; blob: Sealed; context: string }[] }>("GET", "/sync"),
  ackSync: (id: string) => call<void>("DELETE", `/sync/${encodeURIComponent(id)}`),
};

export interface Institution {
  id: string;
  name: string;
  offers: ("cash" | "retirement" | "investment" | "debt")[];
}

export interface LinkView {
  id: string;
  institution: { id: string; name: string };
  createdAt: string;
  lastSyncAt?: string;
  /** Transactions shared for this link (off by default). */
  transactions?: boolean;
  status: "ok" | "needs_reconnect";
}

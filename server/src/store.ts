import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Everything the server persists about a user. Note what is NOT here: no
 * password, no encryption key, no plaintext financial data. `wrappedDek`,
 * `recovery.wrappedDek` and `vault.blob` are ciphertext the server cannot read.
 */
export interface UserRecord {
  id: string;
  username: string;
  createdAt: string;
  /** Public KDF parameters the client needs to re-derive its keys. */
  kdf: { alg: "PBKDF2-SHA256+SK"; iterations: number; salt: string };
  /** scrypt(authVerifier) — the verifier is itself a one-way HKDF output. */
  auth: { hash: string; salt: string };
  /** Data-encryption key, AES-KW/GCM-wrapped under the password-derived KEK. */
  wrappedDek: string;
  /** Same DEK wrapped under a recovery key the user stores offline. */
  recovery: { hash: string; salt: string; wrappedDek: string };
  vault: { version: number; blob: string | null; updatedAt: string };
  /**
   * Public key that synced account data is sealed to, and its private half wrapped under the
   * vault DEK (ciphertext the server cannot open). Absent until the user links an account.
   */
  sealKey?: { publicKey: string; wrappedPrivateKey: string; createdAt: string };
  /** Linked institutions. `token` is the provider access token, encrypted under a server key. */
  links?: LinkRecord[];
  /** Synced data waiting for the client: sealed to `sealKey`, deleted once the client merges it. */
  sealed?: SealedRecord[];
}

export interface LinkRecord {
  id: string;
  provider: string;
  institution: { id: string; name: string };
  token: string;
  createdAt: string;
  lastSyncAt?: string;
  status: "ok" | "needs_reconnect";
  /** The user turned on transactions for this link (off by default). */
  transactions?: boolean;
  /** When that choice last changed; limits provider calls from toggling. */
  transactionsChangedAt?: string;
}

export interface SealedRecord {
  id: string;
  linkId: string;
  createdAt: string;
  blob: { v: 1; epk: string; iv: string; ct: string };
}

export interface Store {
  getUserByName(username: string): Promise<UserRecord | undefined>;
  getUserById(id: string): Promise<UserRecord | undefined>;
  createUser(user: UserRecord): Promise<void>;
  updateUser(id: string, patch: (u: UserRecord) => UserRecord): Promise<UserRecord>;
  deleteUser(id: string): Promise<void>;
}

export class MemoryStore implements Store {
  protected users = new Map<string, UserRecord>();

  async getUserByName(username: string) {
    const key = username.toLowerCase();
    for (const u of this.users.values()) if (u.username.toLowerCase() === key) return structuredClone(u);
    return undefined;
  }
  async getUserById(id: string) {
    const u = this.users.get(id);
    return u && structuredClone(u);
  }
  async createUser(user: UserRecord) {
    if (await this.getUserByName(user.username)) throw new Error("USERNAME_TAKEN");
    this.users.set(user.id, structuredClone(user));
    await this.persist();
  }
  async updateUser(id: string, patch: (u: UserRecord) => UserRecord) {
    const current = this.users.get(id);
    if (!current) throw new Error("NOT_FOUND");
    const next = patch(structuredClone(current));
    this.users.set(id, next);
    await this.persist();
    return structuredClone(next);
  }
  async deleteUser(id: string) {
    this.users.delete(id);
    await this.persist();
  }
  protected async persist(): Promise<void> {}
}

/**
 * Small JSON-file store with atomic writes (write temp file, then rename) and a
 * serialized write queue. Good for a single-node MVP; swap for Postgres behind
 * the same `Store` interface in production.
 */
export class JsonFileStore extends MemoryStore {
  private queue: Promise<void> = Promise.resolve();
  private constructor(private file: string) {
    super();
  }

  static async open(file: string): Promise<JsonFileStore> {
    const store = new JsonFileStore(file);
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    try {
      const raw = JSON.parse(await fs.readFile(file, "utf8")) as { users: UserRecord[] };
      for (const u of raw.users) store.users.set(u.id, u);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    return store;
  }

  protected override persist(): Promise<void> {
    const snapshot = JSON.stringify({ users: [...this.users.values()] });
    const write = async () => {
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, snapshot, { mode: 0o600 });
      await fs.rename(tmp, this.file);
    };
    this.queue = this.queue.then(write, write);
    return this.queue;
  }
}

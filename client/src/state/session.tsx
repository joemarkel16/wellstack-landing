import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, setToken } from "../api";
import {
  decryptJson,
  deriveFromPassword,
  deriveFromRecoveryKey,
  encryptJson,
  generateDek,
  generateRecoveryKey,
  newKdfParams,
  unwrapDek,
  wrapDek,
} from "../crypto/vault";
import { emptyProfile, type Profile } from "../engine/types";

export type SaveState = "idle" | "pending" | "saving" | "saved" | "error" | "conflict";

interface Unlocked {
  username: string;
  profile: Profile;
}

interface SessionApi {
  session: Unlocked | null;
  saveState: SaveState;
  saveError: string | null;
  register(username: string, password: string): Promise<string>;
  login(username: string, password: string): Promise<void>;
  recover(username: string, recoveryKey: string, newPassword: string): Promise<string>;
  lock(reason?: string): void;
  lockReason: string | null;
  updateProfile(fn: (p: Profile) => Profile): void;
  replaceProfile(p: Profile): void;
  changePassword(current: string, next: string): Promise<void>;
  rotateRecoveryKey(password: string): Promise<string>;
  deleteAccount(password: string): Promise<void>;
}

const Ctx = createContext<SessionApi | null>(null);

/** Secrets live in this closure-held ref only: never in React state, storage, or the URL. */
interface Secrets {
  dek: CryptoKey;
  wrappedDek: string;
  version: number;
}

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll", "pointermove"] as const;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Unlocked | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lockReason, setLockReason] = useState<string | null>(null);
  const secrets = useRef<Secrets | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef<Profile | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const lock = useCallback((reason?: string) => {
    window.clearTimeout(saveTimer.current);
    if (secrets.current) api.logout().catch(() => {});
    secrets.current = null;
    latest.current = null;
    setToken(null);
    setSession(null);
    setSaveState("idle");
    setLockReason(reason ?? null);
  }, []);

  const open = useCallback((username: string, token: string, s: Secrets, profile: Profile) => {
    setToken(token);
    secrets.current = s;
    latest.current = profile;
    setLockReason(null);
    setSaveState("idle");
    setSession({ username, profile });
  }, []);

  const readVault = async (dek: CryptoKey, blob: string | null) => (blob ? await decryptJson<Profile>(dek, blob) : emptyProfile());

  const register = useCallback(
    async (username: string, password: string) => {
      const kdf = newKdfParams();
      const { authVerifier, kek } = await deriveFromPassword(password, kdf);
      const dek = await generateDek();
      const wrappedDek = await wrapDek(dek, kek);
      const recoveryKey = generateRecoveryKey();
      const rec = await deriveFromRecoveryKey(recoveryKey);
      const profile = emptyProfile();
      const res = await api.register({
        username,
        kdf,
        authVerifier,
        wrappedDek,
        recovery: { verifier: rec.authVerifier, wrappedDek: await wrapDek(dek, rec.kek) },
        vault: await encryptJson(dek, profile),
      });
      // Swap the extractable DEK for a non-extractable copy for the session.
      const sessionDek = await unwrapDek(wrappedDek, kek);
      open(res.username, res.token, { dek: sessionDek, wrappedDek, version: res.vault.version }, profile);
      return recoveryKey;
    },
    [open],
  );

  const login = useCallback(
    async (username: string, password: string) => {
      const { kdf } = await api.params(username);
      const { authVerifier, kek } = await deriveFromPassword(password, kdf);
      const res = await api.login(username, authVerifier);
      setToken(res.token);
      const dek = await unwrapDek(res.wrappedDek, kek);
      const profile = await readVault(dek, res.vault.blob);
      open(res.username, res.token, { dek, wrappedDek: res.wrappedDek, version: res.vault.version }, profile);
    },
    [open],
  );

  const recover = useCallback(
    async (username: string, recoveryKey: string, newPassword: string) => {
      const rec = await deriveFromRecoveryKey(recoveryKey);
      const r = await api.recover(username, rec.authVerifier);
      setToken(r.token);
      const exportable = await unwrapDek(r.recoveryWrappedDek, rec.kek, true);
      const kdf = newKdfParams();
      const next = await deriveFromPassword(newPassword, kdf);
      const wrappedDek = await wrapDek(exportable, next.kek);
      // The used recovery key is rotated, since it may have been exposed.
      const newRecoveryKey = generateRecoveryKey();
      const nr = await deriveFromRecoveryKey(newRecoveryKey);
      const { token } = await api.changeCredentials({
        kdf,
        authVerifier: next.authVerifier,
        wrappedDek,
        recovery: { verifier: nr.authVerifier, wrappedDek: await wrapDek(exportable, nr.kek) },
      });
      setToken(token);
      const dek = await unwrapDek(wrappedDek, next.kek);
      const vault = await api.getVault();
      open(r.username, token, { dek, wrappedDek, version: vault.version }, await readVault(dek, vault.blob));
      return newRecoveryKey;
    },
    [open],
  );

  // ---------- encrypted autosave ----------

  const flush = useCallback(async () => {
    const s = secrets.current;
    const profile = latest.current;
    if (!s || !profile) return;
    setSaveState("saving");
    try {
      const blob = await encryptJson(s.dek, profile);
      const res = await api.putVault(s.version, blob);
      if (secrets.current === s) s.version = res.version;
      setSaveState((st) => (st === "saving" ? "saved" : st));
      setSaveError(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === "VERSION_CONFLICT") {
        // Another device saved first: load its copy rather than overwrite it.
        const remote = (e.body as { vault: { version: number; blob: string } }).vault;
        s.version = remote.version;
        const profileRemote = await decryptJson<Profile>(s.dek, remote.blob);
        latest.current = profileRemote;
        setSession((cur) => cur && { ...cur, profile: profileRemote });
        setSaveState("conflict");
        setSaveError("Your vault was changed on another device. We loaded the latest version — please re-apply your last edit.");
      } else if (e instanceof ApiError && e.status === 401) {
        lock("Your session expired. Sign in again to continue.");
      } else {
        setSaveState("error");
        setSaveError(e instanceof Error ? e.message : "Save failed.");
      }
    }
  }, [lock]);

  const scheduleSave = useCallback(() => {
    setSaveState("pending");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saving.current = saving.current.then(flush);
    }, 700);
  }, [flush]);

  const updateProfile = useCallback(
    (fn: (p: Profile) => Profile) => {
      setSession((cur) => {
        if (!cur) return cur;
        const profile = fn(cur.profile);
        latest.current = profile;
        return { ...cur, profile };
      });
      scheduleSave();
    },
    [scheduleSave],
  );

  const replaceProfile = useCallback((p: Profile) => updateProfile(() => p), [updateProfile]);

  // ---------- credential management ----------

  const reauth = async (password: string) => {
    const s = secrets.current;
    if (!s || !session) throw new Error("Locked");
    const { kdf } = await api.params(session.username);
    const cur = await deriveFromPassword(password, kdf);
    let exportable: CryptoKey;
    try {
      exportable = await unwrapDek(s.wrappedDek, cur.kek, true);
    } catch {
      throw new Error("Current password is incorrect.");
    }
    return { cur, kdf, exportable, s };
  };

  const changePassword = useCallback(
    async (current: string, next: string) => {
      const { cur, exportable, s } = await reauth(current);
      const kdf = newKdfParams();
      const derived = await deriveFromPassword(next, kdf);
      const wrappedDek = await wrapDek(exportable, derived.kek);
      const { token } = await api.changeCredentials({ currentAuthVerifier: cur.authVerifier, kdf, authVerifier: derived.authVerifier, wrappedDek });
      setToken(token);
      s.wrappedDek = wrappedDek;
    },
    [session],
  );

  const rotateRecoveryKey = useCallback(
    async (password: string) => {
      const { cur, kdf, exportable } = await reauth(password);
      const recoveryKey = generateRecoveryKey();
      const rec = await deriveFromRecoveryKey(recoveryKey);
      const { token } = await api.changeCredentials({
        currentAuthVerifier: cur.authVerifier,
        kdf,
        authVerifier: cur.authVerifier,
        wrappedDek: secrets.current!.wrappedDek,
        recovery: { verifier: rec.authVerifier, wrappedDek: await wrapDek(exportable, rec.kek) },
      });
      setToken(token);
      return recoveryKey;
    },
    [session],
  );

  const deleteAccount = useCallback(
    async (password: string) => {
      const { cur } = await reauth(password);
      await api.deleteAccount(cur.authVerifier);
      secrets.current = null;
      lock("Your account and encrypted vault were permanently deleted.");
    },
    [session, lock],
  );

  // ---------- auto-lock on inactivity ----------

  const autoLockMinutes = session?.profile.settings.autoLockMinutes ?? 10;
  const unlocked = !!session;
  useEffect(() => {
    if (!unlocked) return;
    let timer: number;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => lock("Locked after inactivity to protect your data."), autoLockMinutes * 60_000);
    };
    arm();
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, arm));
    };
  }, [unlocked, autoLockMinutes, lock]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (saveState === "pending" || saveState === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [saveState]);

  const value = useMemo<SessionApi>(
    () => ({
      session,
      saveState,
      saveError,
      register,
      login,
      recover,
      lock,
      lockReason,
      updateProfile,
      replaceProfile,
      changePassword,
      rotateRecoveryKey,
      deleteAccount,
    }),
    [session, saveState, saveError, register, login, recover, lock, lockReason, updateProfile, replaceProfile, changePassword, rotateRecoveryKey, deleteAccount],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}

/** Narrowed hook for screens that only render when unlocked. */
export function useVault() {
  const s = useSession();
  if (!s.session) throw new Error("Vault is locked");
  return { ...s, username: s.session.username, profile: s.session.profile };
}

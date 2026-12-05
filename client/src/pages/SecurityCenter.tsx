import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../api";
import { SelectField, TextField } from "../components/fields";
import { Icon } from "../components/icons";
import { passwordStrength } from "../crypto/vault";
import { emptyProfile, type Profile } from "../engine/types";
import { useVault } from "../state/session";
import { deviceStore } from "../state/device";
import { EmergencyKitPanel } from "./Auth";

function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "good" | "error"; text: string } | null>(null);
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ kind: "good", text });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, run, setMsg };
}

export function SecurityCenter() {
  const { profile, username, secretKey, updateProfile, replaceProfile, changePassword, rotateRecoveryKey, deleteAccount } = useVault();
  const [kdfInfo, setKdfInfo] = useState<{ iterations: number; createdAt: string } | null>(null);
  useEffect(() => {
    api.account().then((a) => setKdfInfo({ iterations: a.kdf.iterations, createdAt: a.createdAt }), () => {});
  }, []);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Security</p>
          <h1>Your vault</h1>
        </div>
      </header>

      <section className="card security-status">
        <div className="status-item">
          <Icon name="lock" />
          <div>
            <b>Vault encryption</b>
            <span>AES-256-GCM · random 96-bit nonce per save · 1 KiB padding</span>
          </div>
        </div>
        <div className="status-item">
          <Icon name="key" />
          <div>
            <b>Key derivation</b>
            <span>Password (PBKDF2-SHA256 · {kdfInfo ? kdfInfo.iterations.toLocaleString() : "600,000"} iterations) + 160-bit Secret Key, combined with HKDF</span>
          </div>
        </div>
        <div className="status-item">
          <Icon name="shield" />
          <div>
            <b>Server knowledge</b>
            <span>Ciphertext and a verifier that can't be used to test password guesses without your Secret Key</span>
          </div>
        </div>
        <div className="status-item">
          <Icon name="device" />
          <div>
            <b>Session</b>
            <span>Keys held in memory as non-extractable CryptoKeys; wiped on lock</span>
          </div>
        </div>
        <div className="form-grid narrow">
          <SelectField
            label="Auto-lock after inactivity"
            value={String(profile.settings.autoLockMinutes)}
            options={["2", "5", "10", "15", "30"].map((v) => ({ value: v, label: `${v} minutes` }))}
            onChange={(v) => updateProfile((p) => ({ ...p, settings: { ...p.settings, autoLockMinutes: Number(v) } }))}
          />
        </div>
      </section>

      <SecretKeyCard username={username} secretKey={secretKey} />
      <ChangePassword changePassword={changePassword} />
      <RotateRecovery rotate={rotateRecoveryKey} />
      <DataPortability profile={profile} replaceProfile={replaceProfile} />
      <DangerZone username={username} deleteAccount={deleteAccount} />
    </div>
  );
}

function ChangePassword({ changePassword }: { changePassword: (a: string, b: string) => Promise<void> }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, msg, run, setMsg } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!passwordStrength(next).ok) return setMsg({ kind: "error", text: "Choose a stronger password: at least 12 characters and hard to guess." });
    if (next !== confirm) return setMsg({ kind: "error", text: "New passwords don't match." });
    run(async () => {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      return "Password changed. Your data key was re-wrapped and other sessions were signed out.";
    });
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>Change password</h2>
      <p className="muted">Your data isn't re-encrypted — only the key that unlocks it is re-wrapped under your new password.</p>
      <div className="form-grid">
        <TextField label="Current password" type="password" value={current} onChange={setCurrent} autoComplete="current-password" />
        <TextField label="New password" type="password" value={next} onChange={setNext} autoComplete="new-password" />
        <TextField label="Confirm new password" type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      </div>
      {msg && <p className={`notice ${msg.kind}`}>{msg.text}</p>}
      <button className="btn primary" disabled={busy || !current || !next}>
        {busy ? "Updating…" : "Change password"}
      </button>
    </form>
  );
}

function RotateRecovery({ rotate }: { rotate: (pw: string) => Promise<string> }) {
  const [password, setPassword] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const { busy, msg, run } = useAction();
  if (key)
    return (
      <section className="card">
        <EmergencyKitPanel title="Your new recovery key" kit={{ username: "", recoveryKey: key }} onDone={() => setKey(null)} />
      </section>
    );
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          setKey(await rotate(password));
          setPassword("");
        });
      }}
    >
      <h2>Recovery key</h2>
      <p className="muted">Lost your recovery key, or worried it was exposed? Generate a new one. The old key stops working immediately.</p>
      <div className="form-grid narrow">
        <TextField label="Confirm with your password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {msg && <p className={`notice ${msg.kind}`}>{msg.text}</p>}
      <button className="btn ghost" disabled={busy || !password}>
        {busy ? "Generating…" : "Generate new recovery key"}
      </button>
    </form>
  );
}

function DataPortability({ profile, replaceProfile }: { profile: Profile; replaceProfile: (p: Profile) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { msg, run } = useAction();
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `wellstack-export-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  const importJson = (file: File) =>
    run(async () => {
      const data = JSON.parse(await file.text()) as Partial<Profile>;
      if (data.schema !== 1 || typeof data.income !== "object" || !Array.isArray(data.expenses)) throw new Error("That file isn't a WellStack export.");
      const base = emptyProfile();
      replaceProfile({ ...base, ...data, settings: { ...base.settings, ...data.settings } } as Profile);
      return "Imported. Your vault has been re-encrypted with the imported data.";
    });
  return (
    <section className="card">
      <h2>Your data</h2>
      <p className="muted">
        Export a readable copy of your profile. <b>The export is not encrypted</b> — store it somewhere you trust and delete it when done.
      </p>
      <div className="row gap">
        <button className="btn ghost" onClick={exportJson}>
          <Icon name="download" size={16} /> Export JSON
        </button>
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={16} /> Import JSON
        </button>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
      </div>
      {msg && <p className={`notice ${msg.kind}`}>{msg.text}</p>}
    </section>
  );
}

function DangerZone({ username, deleteAccount }: { username: string; deleteAccount: (pw: string) => Promise<void> }) {
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const { busy, msg, run } = useAction();
  return (
    <form
      className="card danger"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => deleteAccount(password));
      }}
    >
      <h2>Delete account</h2>
      <p className="muted">Permanently deletes your account and encrypted vault from our servers. This can't be undone.</p>
      <div className="form-grid">
        <TextField label={`Type “${username}” to confirm`} value={typed} onChange={setTyped} autoComplete="off" />
        <TextField label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {msg && <p className={`notice ${msg.kind}`}>{msg.text}</p>}
      <button className="btn danger" disabled={busy || typed !== username || !password}>
        {busy ? "Deleting…" : "Delete account permanently"}
      </button>
    </form>
  );
}

function SecretKeyCard({ username, secretKey }: { username: string; secretKey: string }) {
  const [shown, setShown] = useState(false);
  const [remembered, setRemembered] = useState(() => deviceStore.hasSecretKey(username));
  return (
    <section className="card">
      <h2>Secret Key</h2>
      <p className="muted">
        Needed with your password to sign in on a new device. {remembered ? "This device remembers it." : "This device does not remember it."}
      </p>
      {shown && (
        <div className="recovery-key" aria-label="Secret Key">
          {secretKey.split("-").map((g, i) => (
            <code key={i}>{g}</code>
          ))}
        </div>
      )}
      <div className="row gap">
        <button className="btn ghost" onClick={() => setShown((v) => !v)}>
          <Icon name="eye" size={16} /> {shown ? "Hide" : "Show"} Secret Key
        </button>
        {remembered ? (
          <button
            className="btn ghost"
            onClick={() => {
              deviceStore.forgetSecretKey(username);
              setRemembered(false);
            }}
          >
            Forget on this device
          </button>
        ) : (
          <button
            className="btn ghost"
            onClick={() => {
              deviceStore.saveSecretKey(username, secretKey);
              setRemembered(true);
            }}
          >
            Remember on this device
          </button>
        )}
      </div>
    </section>
  );
}

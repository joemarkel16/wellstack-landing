import { useState, type FormEvent } from "react";
import { TextField } from "../components/fields";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";
import { passwordStrength } from "../crypto/vault";
import { useSession } from "../state/session";

export type AuthMode = "login" | "register" | "recover";

function StrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const s = passwordStrength(password);
  return (
    <span className={`strength strength-${s.label}`}>
      <span className="strength-bar">
        <span />
        <span />
        <span />
        <span />
      </span>
      {s.label === "weak" ? "Weak — use 12+ characters, or a few random words" : `${s.label[0].toUpperCase()}${s.label.slice(1)}`}
    </span>
  );
}

export function RecoveryKeyPanel({ recoveryKey, onDone, title = "Save your recovery key" }: { recoveryKey: string; onDone: () => void; title?: string }) {
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const download = () => {
    const text = `WellStack recovery key\n\n${recoveryKey}\n\nKeep this somewhere safe and offline. It is the only way to regain access if you forget your password.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "wellstack-recovery-key.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="recovery-panel">
      <span className="badge warn">
        <Icon name="key" size={14} /> Shown once
      </span>
      <h2>{title}</h2>
      <p>
        We never see your password or keys, so we can't reset them for you. This recovery key is the <b>only</b> way back in if you
        forget your password. Store it offline — a password manager or printed copy.
      </p>
      <div className="recovery-key" aria-label="Recovery key">
        {recoveryKey.split("-").map((g, i) => (
          <code key={i}>{g}</code>
        ))}
      </div>
      <div className="row gap">
        <button
          className="btn ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(recoveryKey);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <button className="btn ghost" onClick={download}>
          <Icon name="download" size={16} /> Download .txt
        </button>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I have stored my recovery key
        somewhere safe.
      </label>
      <button className="btn primary block" disabled={!confirmed} onClick={onDone}>
        Continue
      </button>
    </div>
  );
}

export function AuthPage({ mode, setMode, onBack, onRecoveryKey }: { mode: AuthMode; setMode: (m: AuthMode) => void; onBack: () => void; onRecoveryKey: (key: string) => void }) {
  const { register, login, recover, lockReason } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsNewPassword = mode !== "login";
  const strength = passwordStrength(password);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (needsNewPassword) {
      if (!strength.ok) return setError("Choose a stronger password: at least 12 characters and hard to guess.");
      if (password !== confirm) return setError("Passwords don't match.");
    }
    setBusy(true);
    try {
      if (mode === "login") await login(username.trim(), password);
      else if (mode === "register") onRecoveryKey(await register(username.trim(), password));
      else onRecoveryKey(await recover(username.trim(), recoveryKey, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const copy = {
    login: { title: "Unlock your vault", cta: "Unlock", busy: "Deriving key & unlocking…" },
    register: { title: "Create your encrypted vault", cta: "Create vault", busy: "Generating keys…" },
    recover: { title: "Recover your account", cta: "Reset password", busy: "Recovering…" },
  }[mode];

  return (
    <div className="auth-layout">
      <aside className="auth-aside">
        <button className="link-btn light" onClick={onBack}>
          ← Back
        </button>
        <Logo light />
        <h2>Your keys never leave this device.</h2>
        <ul className="check-list light">
          <li>
            <Icon name="check" /> Password stretched locally with 600k PBKDF2 rounds
          </li>
          <li>
            <Icon name="check" /> Vault sealed with AES-256-GCM before upload
          </li>
          <li>
            <Icon name="check" /> Server stores only a hashed verifier and ciphertext
          </li>
        </ul>
      </aside>
      <main className="auth-main">
        <form className="auth-card" onSubmit={submit} noValidate>
          <h1>{copy.title}</h1>
          {lockReason && mode === "login" && (
            <p className="notice info">
              <Icon name="lock" size={16} /> {lockReason}
            </p>
          )}
          {mode === "recover" && <p className="muted">Enter the recovery key you saved when you created your vault, then choose a new password.</p>}
          <TextField label="Username" value={username} onChange={setUsername} autoComplete="username" required />
          {mode === "recover" && (
            <TextField label="Recovery key" value={recoveryKey} onChange={setRecoveryKey} autoComplete="off" hint="Format: XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" />
          )}
          <TextField
            label={mode === "login" ? "Password" : "New password"}
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            hint={needsNewPassword ? <StrengthMeter password={password} /> : undefined}
          />
          {needsNewPassword && <TextField label="Confirm password" type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" />}
          {error && (
            <p className="notice error" role="alert">
              <Icon name="alert" size={16} /> {error}
            </p>
          )}
          <button className="btn primary block lg" disabled={busy || !username || !password}>
            {busy ? (
              <>
                <span className="spinner" /> {copy.busy}
              </>
            ) : (
              copy.cta
            )}
          </button>
          <div className="auth-switch">
            {mode === "login" ? (
              <>
                <button type="button" className="link-btn" onClick={() => setMode("register")}>
                  Create a vault
                </button>
                <button type="button" className="link-btn" onClick={() => setMode("recover")}>
                  Forgot password?
                </button>
              </>
            ) : (
              <button type="button" className="link-btn" onClick={() => setMode("login")}>
                Already have a vault? Sign in
              </button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}

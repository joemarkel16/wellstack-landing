import { useState, type FormEvent } from "react";
import { TextField } from "../components/fields";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";
import { passwordStrength } from "../crypto/vault";
import { deviceStore } from "../state/device";
import { useSession, type EmergencyKit } from "../state/session";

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

function KeyBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="kit-key">
      <span className="kit-label">{label}</span>
      <div className="recovery-key" aria-label={label}>
        {value
          .split("-")
          .reduce<string[]>((acc, g, i) => (i === 1 && acc[0] === "S1" ? ["S1-" + g] : [...acc, g]), [])
          .map((g, i) => (
            <code key={i}>{g}</code>
          ))}
      </div>
    </div>
  );
}

/**
 * Shown after sign-up and recovery (and when rotating the recovery key). Both
 * keys are 160-bit secrets the server never sees, so this is the only copy.
 */
export function EmergencyKitPanel({
  kit,
  onDone,
  title = "Save your Emergency Kit",
}: {
  kit: { username: string; secretKey?: string; recoveryKey: string };
  onDone: () => void;
  title?: string;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const text = [
    "WellStack Emergency Kit",
    "",
    `Username:     ${kit.username}`,
    ...(kit.secretKey ? [`Secret Key:   ${kit.secretKey}`] : []),
    `Recovery key: ${kit.recoveryKey}`,
    "",
    "Secret Key: needed with your password to sign in on a new device.",
    "Recovery key: the only way back in if you forget your password or lose your Secret Key.",
    "WellStack cannot see or reset either one. Keep this offline.",
    "",
  ].join("\n");
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "wellstack-emergency-kit.txt" });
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
        {kit.secretKey ? (
          <>
            Your <b>Secret Key</b> is mixed with your password, so a stolen copy of our database can't be used to guess your password. You'll
            need it to sign in on a new device. Your <b>recovery key</b> is the only way back in if you forget your password or lose your Secret Key.
          </>
        ) : (
          <>Your new recovery key is the only way back in if you forget your password or lose your Secret Key. The old one no longer works.</>
        )}{" "}
        We can't see or reset either — store them offline (a password manager or a printed copy).
      </p>
      {kit.secretKey && <KeyBlock label="Secret Key" value={kit.secretKey} />}
      <KeyBlock label="Recovery key" value={kit.recoveryKey} />
      <div className="row gap">
        <button className="btn ghost" onClick={download}>
          <Icon name="download" size={16} /> Download Emergency Kit
        </button>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I have stored {kit.secretKey ? "these keys" : "this key"}{" "}
        somewhere safe.
      </label>
      <button className="btn primary block" disabled={!confirmed} onClick={onDone}>
        Continue
      </button>
    </div>
  );
}

export function AuthPage({ mode, setMode, onBack, onRecoveryKey }: { mode: AuthMode; setMode: (m: AuthMode) => void; onBack: () => void; onRecoveryKey: (kit: EmergencyKit) => void }) {
  const { register, login, recover, lockReason } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [remember, setRemember] = useState(true);
  const [overrideKey, setOverrideKey] = useState(false);
  const knownDevice = username.trim().length >= 3 && deviceStore.hasSecretKey(username);
  const needSecretKey = mode === "login" && (!knownDevice || overrideKey);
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
      if (mode === "login") await login(username.trim(), password, needSecretKey ? secretKey : null, remember);
      else if (mode === "register") onRecoveryKey(await register(username.trim(), password, remember));
      else onRecoveryKey(await recover(username.trim(), recoveryKey, password, remember));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const copy = {
    login: { title: "Unlock your vault", cta: "Unlock", busy: "Deriving keys & unlocking…" },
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
            <Icon name="check" /> Password + device Secret Key combined locally (600k PBKDF2 rounds)
          </li>
          <li>
            <Icon name="check" /> Vault sealed with AES-256-GCM before upload
          </li>
          <li>
            <Icon name="check" /> Nothing we store can be used to guess your password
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
          {needSecretKey && (
            <TextField
              label="Secret Key"
              value={secretKey}
              onChange={setSecretKey}
              autoComplete="off"
              hint="New device? Enter the Secret Key from your Emergency Kit (starts with S1-)."
            />
          )}
          {mode === "login" && knownDevice && !overrideKey && (
            <button type="button" className="link-btn small-link" onClick={() => setOverrideKey(true)}>
              This device remembers your Secret Key · use a different one
            </button>
          )}
          {(mode !== "login" || needSecretKey) && (
            <label className="checkbox small-check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Remember my Secret Key on this device (uncheck on shared computers)
            </label>
          )}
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

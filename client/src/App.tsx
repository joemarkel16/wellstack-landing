import { useEffect, useRef, useState } from "react";
import { AppShell } from "./pages/AppShell";
import { AuthPage, RecoveryKeyPanel, type AuthMode } from "./pages/Auth";
import { Landing } from "./pages/Landing";
import { useSession } from "./state/session";

export function App() {
  const { session, lockReason } = useSession();
  const [screen, setScreen] = useState<"landing" | "auth">(lockReason ? "auth" : "landing");
  const [mode, setMode] = useState<AuthMode>("login");
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  // Whenever the vault locks (manually, on inactivity, expiry or deletion), land on sign-in.
  const wasUnlocked = useRef(false);
  useEffect(() => {
    if (wasUnlocked.current && !session) {
      setMode("login");
      setScreen("auth");
    }
    wasUnlocked.current = !!session;
  }, [session]);

  if (pendingKey && session) {
    return (
      <div className="center-screen">
        <RecoveryKeyPanel recoveryKey={pendingKey} onDone={() => setPendingKey(null)} />
      </div>
    );
  }
  if (session) return <AppShell />;
  if (screen === "auth") {
    return <AuthPage mode={mode} setMode={setMode} onBack={() => setScreen("landing")} onRecoveryKey={setPendingKey} />;
  }
  return (
    <Landing
      onStart={() => {
        setMode("register");
        setScreen("auth");
      }}
      onSignIn={() => {
        setMode("login");
        setScreen("auth");
      }}
    />
  );
}

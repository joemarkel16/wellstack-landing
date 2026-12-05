import { useEffect, useRef, useState } from "react";
import { AppShell } from "./pages/AppShell";
import { AuthPage, EmergencyKitPanel, type AuthMode } from "./pages/Auth";
import { Landing } from "./pages/Landing";
import { useSession, type EmergencyKit } from "./state/session";

export function App() {
  const { session, lockReason } = useSession();
  const [screen, setScreen] = useState<"landing" | "auth">(lockReason ? "auth" : "landing");
  const [mode, setMode] = useState<AuthMode>("login");
  const [pendingKit, setPendingKit] = useState<EmergencyKit | null>(null);

  // Whenever the vault locks (manually, on inactivity, expiry or deletion), land on sign-in.
  const wasUnlocked = useRef(false);
  useEffect(() => {
    if (wasUnlocked.current && !session) {
      setMode("login");
      setScreen("auth");
    }
    wasUnlocked.current = !!session;
  }, [session]);

  if (pendingKit && session) {
    return (
      <div className="center-screen">
        <EmergencyKitPanel kit={pendingKit} onDone={() => setPendingKit(null)} />
      </div>
    );
  }
  if (session) return <AppShell />;
  if (screen === "auth") {
    return <AuthPage mode={mode} setMode={setMode} onBack={() => setScreen("landing")} onRecoveryKey={setPendingKit} />;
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

import { useEffect, useRef, useState } from "react";
import { OwedApp } from "./owed/OwedApp";
import { AuthPage, EmergencyKitPanel, type AuthMode } from "./pages/Auth";
import { Welcome } from "./owed/Welcome";
import "./owed/owed.css";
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
      <div className="center-screen ow-dark">
        <EmergencyKitPanel kit={pendingKit} onDone={() => setPendingKit(null)} />
      </div>
    );
  }
  if (session) return <OwedApp />;
  if (screen === "auth") {
    return (
      <div className="ow-dark">
        <AuthPage mode={mode} setMode={setMode} onBack={() => setScreen("landing")} onRecoveryKey={setPendingKit} />
      </div>
    );
  }
  return (
    <Welcome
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

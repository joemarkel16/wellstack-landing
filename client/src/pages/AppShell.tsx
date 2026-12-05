import { useMemo, useState } from "react";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";
import { advise } from "../engine/advisor";
import { useVault, type SaveState } from "../state/session";
import { DebtPlanner } from "./DebtPlanner";
import { Overview } from "./Overview";
import { ProfileEditor } from "./ProfileEditor";
import { RetirementPlanner } from "./RetirementPlanner";
import { SecurityCenter } from "./SecurityCenter";

export type View = "overview" | "profile" | "debt" | "retirement" | "security";

const NAV: { id: View; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "home" },
  { id: "profile", label: "Profile", icon: "user" },
  { id: "debt", label: "Debt payoff", icon: "card" },
  { id: "retirement", label: "Retirement", icon: "trend" },
  { id: "security", label: "Security", icon: "shield" },
];

const SAVE_LABEL: Record<SaveState, string> = {
  idle: "Encrypted & synced",
  pending: "Unsaved changes…",
  saving: "Encrypting & saving…",
  saved: "Encrypted & saved",
  error: "Save failed",
  conflict: "Reloaded latest",
};

export function AppShell() {
  const { profile, lock, saveState, saveError, username } = useVault();
  const [view, setView] = useState<View>("overview");
  const advice = useMemo(() => advise(profile), [profile]);

  return (
    <div className="app">
      <aside className="sidebar">
        <Logo light />
        <nav aria-label="Main">
          {NAV.map((n) => (
            <button key={n.id} className={`nav-item ${view === n.id ? "active" : ""}`} aria-current={view === n.id ? "page" : undefined} onClick={() => setView(n.id)}>
              <Icon name={n.icon} /> {n.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className={`save-state save-${saveState}`} role="status">
            <Icon name={saveState === "error" ? "alert" : "lock"} size={14} /> {SAVE_LABEL[saveState]}
          </span>
          <span className="who">{username}</span>
          <button className="btn ghost light sm block" onClick={() => lock()}>
            <Icon name="lock" size={14} /> Lock vault
          </button>
        </div>
      </aside>
      <main className="content">
        {saveError && (saveState === "error" || saveState === "conflict") && (
          <p className="notice error banner" role="alert">
            <Icon name="alert" size={16} /> {saveError}
          </p>
        )}
        {view === "overview" && <Overview advice={advice} go={setView} />}
        {view === "profile" && <ProfileEditor />}
        {view === "debt" && <DebtPlanner defaultExtra={Math.max(0, advice.cashFlow.surplus)} />}
        {view === "retirement" && <RetirementPlanner />}
        {view === "security" && <SecurityCenter />}
        <p className="disclaimer">
          WellStack computes educational guidance from the numbers you enter, using documented rules of thumb. It doesn't recommend securities or allocations and isn't tax or legal advice.
        </p>
      </main>
    </div>
  );
}

import { advise } from "../engine/advisor";
import { DebtPlanner } from "../pages/DebtPlanner";
import { ProfileEditor } from "../pages/ProfileEditor";
import { RetirementPlanner } from "../pages/RetirementPlanner";
import { SecurityCenter } from "../pages/SecurityCenter";
import { useVault, type SaveState } from "../state/session";
import type { Model } from "./model";
import { Back, Ico } from "./ui";
import { previewOn } from "./preview";
import type { Go, Panel } from "./OwedApp";

const SAVE: Record<SaveState, string> = {
  idle: "Encrypted and synced",
  pending: "Unsaved changes",
  saving: "Encrypting and saving",
  saved: "Encrypted and saved",
  error: "Save failed",
  conflict: "Reloaded latest",
};

const ACCENTS = [
  { id: "mint", label: "Mint", color: "#9FE8C4" },
  { id: "gold", label: "Gold", color: "#E9D8A6" },
  { id: "blue", label: "Blue", color: "#A9C8FF" },
];

export function You({ m, go, panel, accent, setAccent }: { m: Model; go: Go; panel?: Panel; accent: string; setAccent: (a: string) => void }) {
  const { lock, saveState, username } = useVault();
  if (panel) {
    return (
      <>
        <header className="ow-head">
          <Back onClick={() => go({ name: "you" })} label="You" />
        </header>
        <div className="ow-legacy">
          {panel === "profile" && <ProfileEditor />}
          {panel === "debt" && <DebtPlanner defaultExtra={Math.max(0, advise(m.profile).cashFlow.surplus)} />}
          {panel === "retirement" && <RetirementPlanner />}
          {panel === "security" && <SecurityCenter />}
        </div>
      </>
    );
  }
  const rows: { label: string; sub: string; to: Parameters<Go>[0] }[] = [
    { label: "All accounts", sub: "Connect, refresh, disconnect", to: { name: "accounts" } },
    { label: "Forgotten money", sub: "Unclaimed property and old workplace plans", to: { name: "forgotten" } },
    { label: "Money calendar", sub: "Tax dates, renewals, open enrollment", to: { name: "calendar" } },
    { label: "Changing jobs", sub: "What to do before you leave and after you start", to: { name: "jobchange" } },
    { label: "Recurring charges", sub: "Subscriptions, price rises, charges after cancelling", to: { name: "subscriptions" } },
    { label: "When to get a pro", sub: "Where a person is worth more than an app", to: { name: "pro" } },
    ...(previewOn() ? [{ label: "Investing (preview)", sub: "Demo only: fund fees, target-date year, widely held ETFs", to: { name: "invest" } as const }] : []),
    { label: "Your numbers", sub: "Pay, spending, benefits, balances", to: { name: "you", panel: "profile" } },
    { label: "Debt payoff planner", sub: "Avalanche or snowball, month by month", to: { name: "you", panel: "debt" } },
    { label: "Retirement planner", sub: "Simulated against history", to: { name: "you", panel: "retirement" } },
    { label: "Security", sub: "Password, recovery kit, devices", to: { name: "you", panel: "security" } },
    { label: "The four questions", sub: "Answer them again", to: { name: "onboarding" } },
  ];
  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "home" })} />
        <span className={`ow-sync ${saveState === "error" ? "bad" : ""}`}><i /> {SAVE[saveState]}</span>
      </header>
      <h1 className="ow-h1">{username}</h1>
      <section>
        {rows.map((r) => (
          <button key={r.label} className="ow-row" onClick={() => go(r.to)}>
            <span className="l"><span>{r.label}</span><small>{r.sub}</small></span>
            <Ico name="chev" />
          </button>
        ))}
      </section>
      <section>
        <div className="ow-section-title"><span>Accent</span></div>
        <div style={{ display: "flex", gap: 10 }} role="radiogroup" aria-label="Accent colour">
          {ACCENTS.map((a) => (
            <button key={a.id} role="radio" aria-checked={accent === a.id} aria-label={a.label} className="ow-avatar"
              style={{ background: a.color, boxShadow: accent === a.id ? "0 0 0 2px var(--ink), 0 0 0 4px " + a.color : undefined }}
              onClick={() => setAccent(a.id)} />
          ))}
        </div>
      </section>
      <button className="ow-btn ghost block" onClick={() => lock()}><Ico name="lock" /> Lock</button>
      <p className="muted" style={{ fontSize: 12 }}>
        Owed computes education from your own numbers using documented rules. It doesn't recommend securities or allocations and isn't tax or legal advice.
      </p>
    </>
  );
}

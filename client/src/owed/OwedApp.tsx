import { Decode } from "./Decode";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession, useVault } from "../state/session";
import { Accounts } from "./Accounts";
import { Forgotten } from "./Forgotten";
import { Subscriptions } from "./Subscriptions";
import { Calendar } from "./Calendar";
import { JobChange } from "./JobChange";
import { Pro } from "./Pro";
import { Invest } from "./Invest";
import { Home } from "./Home";
import { useBookkeeping, useModel } from "./model";
import { Move } from "./Move";
import { Onboarding } from "./Onboarding";
import { Receipt } from "./Receipt";
import { Recap } from "./Recap";
import { Ico, Toast } from "./ui";
import { Worth } from "./Worth";
import { You } from "./You";
import "./owed.css";

export type Panel = "profile" | "debt" | "retirement" | "security";
export type Route =
  | { name: "home" }
  | { name: "move"; key: string }
  | { name: "worth" }
  | { name: "accounts" }
  | { name: "recap"; month: string }
  | { name: "year" }
  | { name: "forgotten" }
  | { name: "subscriptions" }
  | { name: "calendar" }
  | { name: "jobchange" }
  | { name: "pro" }
  | { name: "invest" }
  | { name: "onboarding" }
  | { name: "decode" }
  | { name: "you"; panel?: Panel };
export type Go = (r: Route) => void;

const TABS: { name: "home" | "worth" | "year"; label: string; icon: string }[] = [
  { name: "home", label: "Found", icon: "found" },
  { name: "worth", label: "Worth", icon: "worth" },
  { name: "year", label: "Year", icon: "year" },
];
const tabOf = (r: Route) => (r.name === "worth" || r.name === "accounts" ? "worth" : r.name === "year" ? "year" : "home");

export function OwedApp() {
  const m = useModel();
  const { username, saveError, saveState } = useVault();
  const { linker } = useSession();
  useBookkeeping(m);

  const fresh = !m.profile.settings.onboardedAt && m.profile.accounts.length + m.profile.debts.length === 0 && !m.profile.income.monthlyNet;
  const [route, setRoute] = useState<Route>(fresh ? { name: "onboarding" } : { name: "home" });
  const [toast, setToast] = useState<string | null>(null);
  const [accent, setAccent] = useState(() => localStorage.getItem("owed.accent") ?? "mint");
  const [syncNote, setSyncNote] = useState<{ text: string; bad?: boolean }>();
  const main = useRef<HTMLElement>(null);

  const go = useCallback<Go>((r) => {
    setRoute(r);
    window.scrollTo({ top: 0 });
    // Move focus to the new screen for keyboard and screen-reader users.
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    localStorage.setItem("owed.accent", accent);
  }, [accent]);

  // Pull anything synced while we were away (sealed to this device), once per unlock.
  useEffect(() => {
    const l = linker();
    if (!l) return;
    l.pull()
      .then((n) => n && setSyncNote({ text: `Updated ${n} ${n === 1 ? "account" : "accounts"} just now` }))
      .catch(() => setSyncNote({ text: "Couldn't open the latest account update", bad: true }));
  }, [linker]);

  const screen = (() => {
    switch (route.name) {
      case "home": return <Home m={m} go={go} username={username} syncNote={syncNote} />;
      case "move": return <Move m={m} moveKey={route.key} go={go} toast={setToast} />;
      case "worth": return <Worth m={m} go={go} />;
      case "accounts": return <Accounts m={m} go={go} toast={setToast} />;
      case "recap": return <Recap m={m} month={route.month} go={go} />;
      case "forgotten": return <Forgotten m={m} go={go} />;
      case "subscriptions": return <Subscriptions m={m} go={go} toast={setToast} />;
      case "calendar": return <Calendar m={m} go={go} toast={setToast} />;
      case "pro": return <Pro m={m} go={go} />;
      case "invest": return <Invest m={m} go={go} />;
      case "jobchange": return <JobChange m={m} go={go} toast={setToast} />;
      case "year": return <Receipt m={m} username={username} />;
      case "onboarding": return <Onboarding m={m} go={go} />;
      case "decode": return <Decode m={m} go={go} toast={setToast} />;
      case "you": return <You m={m} go={go} panel={route.panel} accent={accent} setAccent={setAccent} />;
    }
  })();

  const current = tabOf(route);
  return (
    <div className="ow" data-accent={accent === "mint" ? undefined : accent} data-save={saveState}>
      <main className="ow-frame" ref={main} tabIndex={-1} style={{ outline: "none" }}>
        {saveError && (saveState === "error" || saveState === "conflict") && <p className="ow-notice" role="alert">{saveError}</p>}
        {screen}
      </main>
      {route.name !== "onboarding" && (
        <nav className="ow-nav" aria-label="Main">
          {TABS.map((t) => (
            <button key={t.name} aria-current={current === t.name ? "page" : undefined} onClick={() => go({ name: t.name } as Route)}>
              <Ico name={t.icon} size={20} />
              {t.label}
            </button>
          ))}
        </nav>
      )}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

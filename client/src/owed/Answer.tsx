import { useState, type FormEvent } from "react";
import type { Question } from "../engine/moneyFound";
import { uid } from "../engine/types";
import type { Model } from "./model";

const num = (s: string) => {
  const n = Number(s.replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** Answer a Money Found question where it's asked, instead of sending the user to a form. */
export function Answer({ q, m }: { q: Question; m: Model }) {
  const [v, setV] = useState("");
  const [unsure, setUnsure] = useState(false);
  const { update } = m;
  const n = num(v);
  const id = `ans-${q.code}`;

  if (q.code === "F11") {
    const set = (a: "yes" | "no") => update((p) => ({ ...p, benefits: { ...p.benefits, studentLoanMatch: a } }));
    return (
      <div className="ow-answer">
        <span>{q.prompt}</span>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ow-btn sm" onClick={() => set("yes")}>Yes</button>
          <button className="ow-btn ghost sm" onClick={() => set("no")}>No</button>
          <button className="ow-btn ghost sm" onClick={() => setUnsure(true)}>Not sure</button>
        </div>
        {unsure && <small className="muted">Search your benefits site for “student loan” or ask HR. It's a newer plan feature, so it may be listed separately from the 401(k).</small>}
      </div>
    );
  }

  const spec = {
    F2: { label: "Interest rate, % APY", placeholder: "0.5", ok: n >= 0 && n <= 25 },
    F3: { label: "Spending, $ a month", placeholder: "$2,400", ok: n > 0 && n < 1e6 },
    F5: { label: "Employer deposit, $ a year", placeholder: "$500", ok: n > 0 && n < 1e5 },
  }[q.code as "F2" | "F3" | "F5"];
  if (!spec) return <div className="ow-answer"><span>{q.prompt}</span></div>;

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!spec.ok) return;
    update((p) => {
      if (q.code === "F2") return { ...p, accounts: p.accounts.map((a) => (a.id === q.ref ? { ...a, apy: n } : a)) };
      if (q.code === "F3") return { ...p, expenses: [...p.expenses, { id: uid(), name: "Everyday spending", monthly: n, kind: "need" }] };
      return { ...p, benefits: { ...p.benefits, employerHsaAnnual: n, hsaNoEmployerDeposit: false } };
    });
  };
  return (
    <form className="ow-answer" onSubmit={save}>
      <label htmlFor={id}>{q.prompt}</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input id={id} className="ow-input" style={{ height: 44, fontSize: 17 }} inputMode="decimal" placeholder={spec.placeholder} aria-label={spec.label} value={v} onChange={(e) => setV(e.target.value)} />
        <button className="ow-btn sm" type="submit" disabled={!spec.ok}>Save</button>
        {q.code === "F5" && (
          <button className="ow-btn ghost sm" type="button" onClick={() => update((p) => ({ ...p, benefits: { ...p.benefits, hsaNoEmployerDeposit: true } }))}>
            None
          </button>
        )}
      </div>
    </form>
  );
}

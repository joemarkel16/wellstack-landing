import { useState } from "react";
import { employerMatchPct, fullMatchContributionPct, logFound, matchTiers, studentLoanPaymentsYearly } from "../engine/moneyFound";
import { fmt, type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

export function Move({ m, moveKey, go, toast }: { m: Model; moveKey: string; go: Go; toast: (t: string) => void }) {
  const { mf, profile, today, update } = m;
  const o = [...mf.open, ...mf.captured, ...mf.dismissed].find((x) => x.key === moveKey);
  const tiers = matchTiers(profile);
  const full = fullMatchContributionPct(tiers);
  const loanPctEarly = profile.benefits.studentLoanMatch === "yes" && profile.income.grossAnnual > 0 ? (studentLoanPaymentsYearly(profile) / profile.income.grossAnnual) * 100 : 0;
  const [pct, setPct] = useState(Math.max(Math.ceil(full - loanPctEarly - 0.05), profile.retirement.contributionPct));

  if (!o) {
    return (
      <>
        <Back onClick={() => go({ name: "home" })} />
        <p className="muted">This move is no longer on your list.</p>
      </>
    );
  }

  const back = () => go(o.code === "F7" ? { name: "forgotten" } : o.code === "F6" ? { name: "subscriptions" } : o.code === "F15" ? { name: "jobchange" } : { name: "home" });
  const salary = profile.income.grossAnnual;
  // With a student-loan match, loan payments count toward the match as if they were contributions.
  const loanPct = loanPctEarly;
  const matchAt = (c: number) => (employerMatchPct(tiers, c + loanPct) / 100) * salary;
  const takeHomeCost = ((pct - profile.retirement.contributionPct) / 100) * salary / 12;

  const done = () => {
    update((p) => {
      let next = { ...p, found: logFound(p.found, o, "captured", today) };
      // Where the profile holds the fact the move changes, record it, so the data agrees.
      if (o.code === "F1") next = { ...next, retirement: { ...next.retirement, contributionPct: pct } };
      if (o.code === "F11") next = { ...next, benefits: { ...next.benefits, studentLoanMatch: "yes", studentLoanMatchEnrolled: true } };
      if (o.code === "F5") next = { ...next, benefits: { ...next.benefits, hsaOpened: true } };
      // A last day moved to the vesting date: record the new date, so the data agrees.
      if (o.key === "F15:vesting" && next.jobChange?.leaving.vestDate) {
        const l = next.jobChange.leaving;
        if (!l.lastDay || l.lastDay < l.vestDate!) next = { ...next, jobChange: { ...next.jobChange, leaving: { ...l, lastDay: l.vestDate } } };
      }
      // A charge after cancelling, sorted out: start watching again from today.
      if (o.code === "F6") {
        const id = o.key.slice("F6:".length);
        next = { ...next, recurring: next.recurring.map((r) => (r.id === id ? { ...r, cancelledAt: today, stillChargingSince: undefined } : r)) };
      }
      // An old plan found and back in view joins Worth as an account the user can keep updated.
      if (o.key.startsWith("F7:plan:")) {
        const id = o.key.slice("F7:plan:".length);
        const emp = next.forgotten.employers.find((e) => e.id === id);
        if (emp && !next.accounts.some((a) => a.id === `forgotten-${id}`))
          next = { ...next, accounts: [...next.accounts, { id: `forgotten-${id}`, name: `${emp.name} 401(k)`, type: "retirement", kind: "401k", balance: o.amount }] };
      }
      return next;
    });
    toast(o.key.startsWith("F7:plan:") ? `Found: ${fmt(o.amount)} is back in your Worth.` : o.code === "F7" ? `Claimed: ${fmt(o.amount)} is back in your pocket.` : `Captured. ${fmt(o.amount)}${o.cadence === "yearly" ? " a year" : ""} is in your pocket.`);
    back();
  };
  const skip = () => {
    update((p) => ({ ...p, found: logFound(p.found, o, "dismissed", today) }));
    toast("Set aside. It won't count toward your total.");
    back();
  };
  const restore = () => {
    update((p) => ({ ...p, found: p.found.filter((e) => e.key !== o.key) }));
    toast("Back on your list.");
  };

  return (
    <>
      <header className="ow-head">
        <Back onClick={back} />
        <span className="ow-badge">{o.status === "identified" ? o.effort : o.status}</span>
      </header>

      <section className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h1 className="ow-h1">{o.title}</h1>
        <div className="ow-stat">
          <span className="ow-hero tab" style={{ fontSize: 64 }}>+{fmt(o.amount)}</span>
          <span className="muted">{o.cadence === "yearly" ? "a year" : "one time"}</span>
        </div>
        <div className="ow-meta">
          <span>{o.effort}</span>
          <span>{o.confidence} confidence</span>
        </div>
      </section>

      {o.held && (
        <div className="ow-notice" role="note">
          <p style={{ margin: 0 }}>{o.held}</p>
          <button className="ow-btn ghost sm" style={{ marginTop: 10 }} onClick={() => go({ name: "pro" })}>Free help with the month</button>
        </div>
      )}

      {o.why && (
        <section className="ow-why" aria-labelledby="why-title">
          <h2 id="why-title" className="ow-section-title"><span>Why this works</span></h2>
          <p>{o.why}</p>
          {o.source && (
            <p className="ow-source">
              <span className={o.source.verified ? "ow-badge" : "ow-badge warn"}>{o.source.verified ? "Checked" : "Not yet checked"}</span>
              {o.source.text}
              {o.source.checked && <> · {new Date(o.source.checked + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</>}
            </p>
          )}
        </section>
      )}

      {o.code === "F1" && o.status === "identified" && salary > 0 && (
        <section className="ow-card">
          <div className="ow-stat">
            <label htmlFor="ow-pct">Your contribution</label>
            <span className="tab" style={{ fontSize: 22, fontWeight: 600 }}>{pct}%</span>
          </div>
          <input id="ow-pct" className="ow-range" type="range" min={0} max={Math.max(15, full + 5)} step={1} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
          <div className="ow-stat tab"><span className="muted">Employer adds</span><b>{fmt(matchAt(pct))} a year</b></div>
          <div className="ow-stat tab">
            <span className="muted">Take-home change (before tax savings)</span>
            <span>{fmt(-takeHomeCost)} a month</span>
          </div>
          {loanPct > 0 && <p className="muted" style={{ fontSize: 13 }}>Includes your student loan payments, which your plan counts toward the match once you're enrolled.</p>}
          {matchAt(full) - matchAt(pct) >= 1 && <p className="ow-notice">At {pct}% you leave {fmt(matchAt(full) - matchAt(pct))} a year of match unclaimed.</p>}
        </section>
      )}

      {o.steps.length > 0 && (
        <section>
          <div className="ow-section-title"><span>How</span></div>
          <ol className="ow-checklist">
            {o.steps.map((s, i) => (
              <li key={i}><span className="n">{i + 1}</span><span>{s}</span></li>
            ))}
          </ol>
        </section>
      )}

      <details className="ow-disclose">
        <summary><span>How we worked this out</span><Ico name="chev" /></summary>
        <ul>{o.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
      </details>

      <div className="ow-actions">
        {o.status === "identified" && (
          <>
            <button className="ow-btn block" onClick={done}>
              <Ico name="check" /> {o.key.startsWith("F7:state:") ? "I've claimed it" : o.key.startsWith("F7:plan:") ? "It's back in view" : o.code === "F11" ? "I've enrolled" : o.code === "F12" || o.code === "F13" ? "I claimed it on my return" : o.code === "F6" ? "The charges stopped" : o.key === "F15:vesting" ? "My last day is now on or after it" : o.key === "F15:fsa" ? "I've spent it" : "I did this"}
            </button>
            <button className="ow-btn ghost block" onClick={skip}>Not for me</button>
          </>
        )}
        {o.status === "dismissed" && <button className="ow-btn ghost block" onClick={restore}>Put it back on my list</button>}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>
        Education from your own numbers, not a recommendation of any product or security. We count money as yours only when you mark it done or your
        accounts show it.
      </p>
    </>
  );
}

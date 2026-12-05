import { useState } from "react";
import { employerMatchPct, fullMatchContributionPct, logFound, matchTiers } from "../engine/moneyFound";
import { fmt, type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

export function Move({ m, moveKey, go, toast }: { m: Model; moveKey: string; go: Go; toast: (t: string) => void }) {
  const { mf, profile, today, update } = m;
  const o = [...mf.open, ...mf.captured, ...mf.dismissed].find((x) => x.key === moveKey);
  const tiers = matchTiers(profile);
  const full = fullMatchContributionPct(tiers);
  const [pct, setPct] = useState(Math.max(full, profile.retirement.contributionPct));

  if (!o) {
    return (
      <>
        <Back onClick={() => go({ name: "home" })} />
        <p className="muted">This move is no longer on your list.</p>
      </>
    );
  }

  const salary = profile.income.grossAnnual;
  const matchAt = (c: number) => (employerMatchPct(tiers, c) / 100) * salary;
  const takeHomeCost = ((pct - profile.retirement.contributionPct) / 100) * salary / 12;

  const done = () => {
    update((p) => {
      let next = { ...p, found: logFound(p.found, o, "captured", today) };
      // Where the profile holds the fact the move changes, record it, so the data agrees.
      if (o.code === "F1") next = { ...next, retirement: { ...next.retirement, contributionPct: pct } };
      if (o.code === "F5") next = { ...next, benefits: { ...next.benefits, hsaOpened: true } };
      return next;
    });
    toast(`Captured. ${fmt(o.amount)}${o.cadence === "yearly" ? " a year" : ""} is in your pocket.`);
    go({ name: "home" });
  };
  const skip = () => {
    update((p) => ({ ...p, found: logFound(p.found, o, "dismissed", today) }));
    toast("Set aside. It won't count toward your total.");
    go({ name: "home" });
  };
  const restore = () => {
    update((p) => ({ ...p, found: p.found.filter((e) => e.key !== o.key) }));
    toast("Back on your list.");
  };

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "home" })} />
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
          {pct < full && <p className="ow-notice">At {pct}% you leave {fmt(matchAt(full) - matchAt(pct))} a year of match unclaimed.</p>}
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
            <button className="ow-btn block" onClick={done}><Ico name="check" /> I did this</button>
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

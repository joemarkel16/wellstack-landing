import { monthlyRecap } from "../engine/recap";
import { addMonths, monthName } from "../engine/zeroDay";
import { fmt, type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

export function Recap({ m, month, go }: { m: Model; month: string; go: Go }) {
  const r = monthlyRecap(m.profile, m.mf, month);
  const hasPrev = m.profile.history.some((h) => h.month === addMonths(month, -1));
  const hasNext = m.profile.history.some((h) => h.month === addMonths(month, 1)) && addMonths(month, 1) < m.today.slice(0, 7);
  if (!r) {
    return (
      <>
        <Back onClick={() => go({ name: "home" })} />
        <p className="muted">No recap for {monthName(month)}.</p>
      </>
    );
  }
  const up = (r.change ?? 0) >= 0;
  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "home" })} />
        <span style={{ display: "flex", gap: 8 }}>
          <button className="ow-avatar" aria-label="Previous month" disabled={!hasPrev} onClick={() => go({ name: "recap", month: addMonths(month, -1) })}><Ico name="back" /></button>
          <button className="ow-avatar" aria-label="Next month" disabled={!hasNext} onClick={() => go({ name: "recap", month: addMonths(month, 1) })}><Ico name="chev" /></button>
        </span>
      </header>
      <section className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <span className="ow-kicker">Your recap</span>
        <h1 className="ow-h1" style={{ fontSize: 56 }}>{monthName(month)}</h1>
      </section>
      <section className="ow-card" style={{ background: "var(--accent)", color: "var(--ink)", border: 0 }}>
        <span style={{ fontSize: 14 }}>Net worth {r.change === undefined ? "at month-end" : up ? "went up" : "went down"}</span>
        <span className="serif tab" style={{ fontSize: 64, lineHeight: 0.9 }}>{r.change === undefined ? fmt(r.netWorth) : fmt(Math.abs(r.change))}</span>
        {r.bestYet && <span style={{ fontWeight: 600 }}>Your best month yet.</span>}
        {r.change !== undefined && <span className="tab" style={{ fontSize: 14 }}>Ended the month at {fmt(r.netWorth)}.</span>}
      </section>
      <section>
        <div className="ow-section-title"><span>Moves you made</span></div>
        {r.captured.length === 0 && <p className="muted">None this month. That's fine: one a week is plenty when there's one to do.</p>}
        {r.captured.map((o) => (
          <div key={o.key} className="ow-row">
            <span className="check"><span style={{ color: "var(--accent)" }}><Ico name="check" /></span>{o.title}</span>
            <span className="r tab">{fmt(o.amount)}{o.cadence === "yearly" ? "/yr" : ""}</span>
          </div>
        ))}
      </section>
      {m.zd.status === "projected" && (
        <button className="ow-link-card" onClick={() => go({ name: "worth" })}>
          <span className="grow"><small>Zero Day</small><span className="serif" style={{ fontSize: 26 }}>{monthName(m.zd.month!)}</span></span>
          <Ico name="chev" />
        </button>
      )}
    </>
  );
}

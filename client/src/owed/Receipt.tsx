import { yearReceipt } from "../engine/recap";
import { fmt, type Model } from "./model";
import { Ico } from "./ui";

export function Receipt({ m, username }: { m: Model; username: string }) {
  const year = Number(m.today.slice(0, 4));
  const r = yearReceipt(m.mf, year);
  const total = r.yearly + r.oneTime;
  return (
    <>
      <header className="ow-head">
        <h1 className="ow-h1">{year}</h1>
        {r.lines.length > 0 && <button className="ow-btn ghost sm" onClick={() => window.print()}><Ico name="print" size={16} /> Save</button>}
      </header>
      <article className="ow-receipt ow-in" aria-label={`${year} receipt`}>
        <div className="line"><b>OWED</b><span className="dim">RECEIPT · {year}</span></div>
        <div className="dim">FOR {username.toUpperCase()}</div>
        <div className="rule" />
        {r.lines.length === 0 && <div className="dim">Nothing captured yet this year. Your first move adds the first line.</div>}
        {r.lines.map((l) => (
          <div key={l.key} className="line">
            <span>{l.title.toUpperCase()}</span>
            <span className="tab">{fmt(l.amount)}{l.cadence === "yearly" ? "/YR" : ""}</span>
          </div>
        ))}
        <div className="rule" />
        <div className="dim">KEPT THIS YEAR</div>
        <div className="big tab">{fmt(total)}</div>
        {r.oneTime > 0 && <div className="dim tab">{fmt(r.yearly)} a year + {fmt(r.oneTime)} once</div>}
        <div className="rule" />
        <div className="line dim"><span>STILL WAITING</span><span className="tab">{fmt(r.waiting)}/YR</span></div>
        <div className="dim" style={{ fontSize: 11 }}>
          Counted only when you marked it done or your accounts showed it. Yearly amounts count for twelve months from capture. Waiting money is never added to the total.
        </div>
      </article>
    </>
  );
}

import type { Account } from "../engine/types";
import { monthName } from "../engine/zeroDay";
import { fmt, type Model } from "./model";
import { Ico, Spark } from "./ui";
import type { Go } from "./OwedApp";

const KIND: Record<string, string> = {
  checking: "Checking", savings: "Savings", "401k": "401(k)", "403b": "403(b)", ira: "IRA", roth_ira: "Roth IRA", brokerage: "Brokerage", hsa: "HSA", other: "Account",
};

function Holdings({ a }: { a: Account }) {
  const h = a.holdings!;
  const t = h.stockPct + h.bondPct + h.cashPct || 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingBottom: 12 }}>
      <div className="ow-alloc" role="img" aria-label={`${h.stockPct}% stock funds, ${h.bondPct}% bond funds, ${h.cashPct}% cash`}>
        {h.stockPct > 0 && <span className="s" style={{ flex: h.stockPct / t }} />}
        {h.bondPct > 0 && <span className="b" style={{ flex: h.bondPct / t }} />}
        {h.cashPct > 0 && <span className="c" style={{ flex: h.cashPct / t }} />}
      </div>
      <div className="ow-alloc-legend tab">
        <span><i style={{ background: "var(--accent)" }} />Stocks {h.stockPct}%</span>
        <span><i style={{ background: "#7fa7d9" }} />Bonds {h.bondPct}%</span>
        <span><i style={{ background: "var(--hatch)", boxShadow: "inset 0 0 0 1px rgba(239,237,228,.4)" }} />Cash {h.cashPct}%</span>
      </div>
    </div>
  );
}

export function Worth({ m, go }: { m: Model; go: Go }) {
  const { profile, zd, mf } = m;
  const cash = profile.accounts.filter((a) => a.type === "cash");
  const invest = profile.accounts.filter((a) => a.type !== "cash");
  const total = (xs: { balance: number }[]) => xs.reduce((s, x) => s + x.balance, 0);
  const history = [...profile.history].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);

  const Group = ({ title, items, neg }: { title: string; items: (Account | (typeof profile.debts)[number])[]; neg?: boolean }) =>
    items.length ? (
      <section>
        <div className="ow-section-title"><span>{title}</span><span className="tab">{fmt(neg ? -total(items) : total(items))}</span></div>
        {items.map((a) => (
          <div key={a.id}>
            <div className="ow-row" style={{ borderBottom: "holdings" in a && a.holdings ? 0 : undefined }}>
              <span className="l">
                <span>{a.name}</span>
                <small>
                  {"apr" in a ? `${a.apr}% APR · ${fmt(a.minPayment)} minimum` : [KIND[a.kind ?? "other"], a.apy !== undefined ? `${a.apy}% APY` : ""].filter(Boolean).join(" · ")}
                  {a.source?.linkId ? " · linked" : ""}
                </small>
              </span>
              <span className="r tab">{fmt(neg ? -a.balance : a.balance)}</span>
            </div>
            {"holdings" in a && a.holdings && <Holdings a={a} />}
          </div>
        ))}
      </section>
    ) : null;

  return (
    <>
      <header className="ow-head">
        <h1 className="ow-h1">Worth</h1>
        <button className="ow-btn ghost sm" onClick={() => go({ name: "accounts" })}><Ico name="link" size={16} /> Accounts</button>
      </header>

      <section className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="ow-kicker">Net worth today</span>
        <span className="ow-hero tab">{fmt(zd.netWorth)}</span>
        <Spark points={history} label={`Net worth over the last ${history.length} months`} />
        {history.length >= 2 && (
          <div className="ow-stat muted" style={{ fontSize: 12 }}>
            <span>{monthName(history[0].month, true)}</span>
            <span>{monthName(history[history.length - 1].month, true)}</span>
          </div>
        )}
      </section>

      <section className="ow-card">
        {zd.status === "reached" && <><span className="ow-h2">You're past Zero Day</span><p className="muted">You own more than you owe. Everything from here builds.</p></>}
        {zd.status === "need_history" && <><span className="ow-h2">Zero Day needs three months</span><p className="muted">We project from your own pace. Come back after a few month-ends and the date appears here.</p></>}
        {zd.status === "not_at_this_pace" && (
          <>
            <span className="ow-h2">Not at this pace yet</span>
            <p className="muted">Your net worth hasn't been rising steadily, so we won't guess a date.</p>
            {zd.withMoves && <p>With your open moves: <b>{monthName(zd.withMoves.month)}</b></p>}
          </>
        )}
        {zd.status === "projected" && (
          <>
            <span className="muted" style={{ fontSize: 13 }}>Zero Day</span>
            <span className="ow-h2" style={{ fontSize: 40 }}>{monthName(zd.month!)}</span>
            <p className="muted tab">At your typical pace of {fmt(zd.pace!, true)} a month (the median of your recent months).</p>
            {zd.withMoves && zd.withMoves.monthsAway < zd.monthsAway! && (
              <p className="tab">
                With your open moves: <b style={{ color: "var(--accent)" }}>{monthName(zd.withMoves.month)}</b>, {zd.monthsAway! - zd.withMoves.monthsAway} months sooner.
              </p>
            )}
          </>
        )}
      </section>

      <Group title="Cash" items={cash} />
      <Group title="Investments and retirement" items={invest} />
      {mf.info.some((i) => i.key !== "loan_plans") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {mf.info.filter((i) => i.key !== "loan_plans").map((i) => (
            <p key={i.key} className="ow-info"><b className="soft">{i.title}: {fmt(i.amount)}{i.key === "fees" ? " a year" : ""}.</b> {i.detail}</p>
          ))}
        </section>
      )}
      <Group title="What you owe" items={profile.debts} neg />
      {mf.info.filter((i) => i.key === "loan_plans").map((i) => (
        <p key={i.key} className="ow-info"><b className="soft">{i.title}.</b> {i.detail}</p>
      ))}

      {profile.accounts.length + profile.debts.length === 0 && (
        <button className="ow-btn block" onClick={() => go({ name: "accounts" })}><Ico name="plus" /> Add your accounts</button>
      )}
    </>
  );
}

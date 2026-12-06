import { useState } from "react";
import { monthlyRecap, lastRecapMonth } from "../engine/recap";
import { rhythm } from "../engine/streak";
import { monthName } from "../engine/zeroDay";
import { fmt, firstName, greeting, longDate, type Model } from "./model";
import { Answer } from "./Answer";
import { jobChangeChecklist } from "../engine/jobChange";
import { proSignals } from "../engine/pro";
import { recurringTotals } from "../engine/spending";
import { upcoming } from "./Calendar";
import { Ico } from "./ui";
import type { Go } from "./OwedApp";

export function Home({ m, go, username, syncNote }: { m: Model; go: Go; username: string; syncNote?: { text: string; bad?: boolean } }) {
  const { mf, zd, profile, today } = m;
  const [later, setLater] = useState(0);
  const [all, setAll] = useState(false);
  // A held move (for example, the match while the month doesn't balance) is never this week's move.
  const top = mf.open.find((o) => !o.held);
  const rest = mf.open.filter((o) => o !== top);
  const restYearly = rest.reduce((t, o) => t + (o.cadence === "yearly" ? o.amount : 0), 0);
  const year = today.slice(0, 4);
  // Yearly and one-time money are never added together (honesty rule 5): the headline is yearly.
  const got = mf.totals.capturedYearly;
  const waiting = mf.totals.waitingYearly;
  const total = got + waiting;
  const oneGot = mf.totals.capturedOneTime;
  const oneWaiting = mf.totals.foundOneTime - mf.totals.capturedOneTime;
  const recapMonth = lastRecapMonth(profile, today);
  const recap = recapMonth ? monthlyRecap(profile, mf, recapMonth) : undefined;
  const empty = profile.accounts.length + profile.debts.length === 0 && profile.income.monthlyNet === 0;
  const r = rhythm(profile.found, today);
  const yearly = (xs: typeof mf.open) => xs.filter((o) => o.cadence === "yearly");
  const segs = [...yearly(mf.captured).map((o) => ({ k: o.key, w: o.amount, got: true })), ...yearly(mf.open).map((o) => ({ k: o.key, w: o.amount, got: false }))];

  return (
    <>
      <header className="ow-head">
        <div className="hello">
          <small>{longDate()}</small>
          <b>
            {greeting()}, {firstName(username)}
          </b>
        </div>
        <button className="ow-avatar" aria-label="You: accounts, planners and security" onClick={() => go({ name: "you" })}>
          {firstName(username).charAt(0)}
        </button>
      </header>
      {syncNote && (
        <span className={`ow-sync ${syncNote.bad ? "bad" : ""}`} role="status">
          <i /> {syncNote.text}
        </span>
      )}

      <section className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <span className="ow-kicker">Found for you in {year}, every year</span>
        <span className="ow-hero tab" aria-label={`${fmt(total)} a year found`}>{fmt(total)}</span>
        <div className="ow-bar" role="img" aria-label={`${fmt(got)} captured, ${fmt(waiting)} waiting`}>
          {segs.length ? segs.map((s) => <span key={s.k} className={s.got ? "got" : "wait"} style={{ flex: `${Math.max(s.w, 1)} 1 0` }} />) : <span className="empty" />}
        </div>
        <div className="ow-legend tab">
          <span><i className="ow-swatch" /><span><b>{fmt(got)}</b> in your pocket</span></span>
          <span><i className="ow-swatch wait" /><span><b>{fmt(waiting)}</b> waiting</span></span>
        </div>
        {oneGot + oneWaiting > 0 && (
          <div className="ow-onetime tab">
            <span>Plus one-time money</span>
            <span>
              {oneGot > 0 && <><b>{fmt(oneGot)}</b> claimed</>}
              {oneGot > 0 && oneWaiting > 0 && " · "}
              {oneWaiting > 0 && <><b>{fmt(oneWaiting)}</b> waiting</>}
            </span>
          </div>
        )}
      </section>

      {empty && (
        <button className="ow-move ow-in" onClick={() => go({ name: "onboarding" })}>
          <div className="top"><span className="ow-pill">Start here</span><span style={{ color: "#3f4a45" }}>2 minutes</span></div>
          <span className="title">Four questions, then we look for money that's already yours</span>
          <div className="bottom"><span className="amt">Nothing leaves this device unencrypted</span><span className="go">Begin <Ico name="arrow" size={16} /></span></div>
        </button>
      )}

      {/* In distress, the way to free help comes before any move (GUARDRAILS G-18). */}
      {!empty && (() => {
        const urgent = proSignals(profile).find((s) => s.level === "now");
        if (!urgent) return null;
        return (
          <button className="ow-link-card" onClick={() => go({ name: "pro" })}>
            <span className="ow-cal ow-cal-q ow-cal-warn" aria-hidden="true">!</span>
            <span className="grow">
              <span style={{ fontWeight: 500 }}>{urgent.title}</span>
              <small>Free help exists for this. See why and how to find it.</small>
            </span>
            <Ico name="chev" />
          </button>
        );
      })()}

      {top && (
        <button className="ow-move ow-in" onClick={() => go({ name: "move", key: top.key })}>
          <div className="top">
            <span className="ow-pill">{r.actedThisWeek ? "Next move, when you're ready" : "This week's move"}</span>
            <span style={{ color: "#3f4a45" }}>{top.effort}</span>
          </div>
          <span className="title">{top.title}</span>
          <div className="bottom">
            <span className="amt tab"><b>+{fmt(top.amount)}</b> {top.cadence === "yearly" ? "a year" : "once"}</span>
            <span className="go">Start <Ico name="arrow" size={16} /></span>
          </div>
        </button>
      )}

      {!top && !empty && mf.needsCheck && (
        <div className="ow-card">
          <span className="ow-h2">One number needs a check</span>
          <p className="muted">Something you entered doesn't add up, so we're holding your moves rather than show figures that could be wrong.</p>
          {mf.questions.map((q) => <Answer key={q.code + (q.ref ?? "")} q={q} m={m} />)}
        </div>
      )}
      {!top && !empty && !mf.needsCheck && profile.found.length === 0 && mf.captured.length === 0 && (
        <div className="ow-card">
          <span className="ow-h2">Nothing to claim right now</span>
          <p className="muted">
            We checked your workplace match, cash, debt, tax credits, benefits and fees, and found nothing worth your time. That's a good sign.
            {mf.questions.length > 0 ? " Answering the questions below could still turn something up." : " We'll look again whenever your numbers change."}
          </p>
        </div>
      )}
      {!top && !empty && !mf.needsCheck && (profile.found.length > 0 || mf.captured.length > 0) && (
        <div className="ow-card">
          <span className="ow-h2">Nothing waiting right now</span>
          <p className="muted">Every move we can see is done or set aside. We'll look again each time your balances update.</p>
        </div>
      )}

      {r.weeks.some((w) => w.acted) && (
        <section className="ow-rhythm">
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontWeight: 500 }}>
              {r.streak >= 2 ? `${r.streak} weeks in a row` : r.streak === 1 ? (r.actedThisWeek ? "Done this week" : "1 week so far") : "Start a new run this week"}
            </span>
            <small className="muted">One move a week, done or set aside on purpose</small>
          </div>
          <div className="weeks" role="img" aria-label={`Last ${r.weeks.length} weeks: ${r.weeks.filter((w) => w.acted).length} with a move${r.actedThisWeek ? "" : ", this week still open"}`}>
            {r.weeks.map((w) => <i key={w.start} className={w.acted ? "on" : w.current ? "now" : ""} />)}
          </div>
        </section>
      )}

      {profile.jobChange && (() => {
        const stake = mf.open.filter((o) => o.code === "F15");
        if (profile.jobChange.appliedAt && !stake.length) return null;
        const left = jobChangeChecklist(profile).filter((i) => !i.done).length;
        return (
          <button className="ow-link-card" onClick={() => go({ name: "jobchange" })}>
            <span className="ow-cal ow-cal-q" aria-hidden="true">→</span>
            <span className="grow">
              <span style={{ fontWeight: 500 }}>
                {stake.length ? `${fmt(stake.reduce((s, o) => s + o.amount, 0))} at stake in your job change` : "Changing jobs"}
              </span>
              <small>{left} {left === 1 ? "thing" : "things"} left on the checklist</small>
            </span>
            <Ico name="chev" />
          </button>
        );
      })()}

      {mf.questions.length > 0 && !mf.needsCheck && (() => {
        // One question at a time: answering removes it; "Ask me later" moves to the next.
        const n = mf.questions.length;
        const i = later % n;
        const q = mf.questions[i];
        return (
          <section className="ow-ask">
            <div className="ow-section-title">
              <span>One answer unlocks more</span>
              {n > 1 && <span className="ow-dots" role="img" aria-label={`Question ${i + 1} of ${n}`}>{mf.questions.map((x, j) => <i key={x.code + (x.ref ?? "")} className={j === i ? "on" : ""} />)}</span>}
            </div>
            <Answer key={q.code + (q.ref ?? "")} q={q} m={m} />
            {n > 1 && <button className="ow-later" onClick={() => setLater(later + 1)}>Ask me later</button>}
          </section>
        );
      })()}

      {!empty && (() => {
        const tiles: { key: string; title: string; sub: string; cal?: string; to: Parameters<Go>[0]; warn?: boolean; big?: boolean }[] = [];
        tiles.push({ key: "decode", title: "Read a pay stub", sub: "Fill in your numbers from the PDF", to: { name: "decode" } });
        const rt = recurringTotals(profile);
        if (rt.count || rt.stillCharging.length) {
          const rose = profile.recurring.filter((x) => x.status === "active" && x.previousMonthly !== undefined && x.previousMonthly < x.monthly).length;
          tiles.push({
            key: "subs",
            title: rt.stillCharging.length ? `${rt.stillCharging[0].name} charged you after you cancelled` : "Subscriptions",
            sub: rt.stillCharging.length ? "Get it back" : `${fmt(rt.monthly)} a month on ${rt.count} recurring ${rt.count === 1 ? "charge" : "charges"}${rose ? `, ${rose} went up` : ""}`,
            to: { name: "subscriptions" },
            warn: rt.stillCharging.length > 0,
          });
        }
        const f = profile.forgotten;
        const started = f.places.length + f.employers.length > 0;
        if (!started || mf.searches.length) {
          const n = mf.searches.length;
          tiles.push({ key: "forgotten", title: "Forgotten money", sub: started ? `${n} ${n === 1 ? "search" : "searches"} to run` : "Look for money in your name", to: { name: "forgotten" } });
        }
        const next = upcoming(m)[0];
        tiles.push({
          key: "cal",
          title: "Coming up",
          sub: next ? `${new Date(next.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}: ${next.title}` : "Nothing in the next six weeks",
          to: { name: "calendar" },
        });
        if (zd.status !== "need_history" && !mf.needsCheck)
          tiles.push({
            key: "zd",
            title: zd.status === "reached" ? "Net worth" : "Zero Day",
            sub: zd.status === "reached" ? fmt(zd.netWorth) : zd.status === "projected" ? monthName(zd.month!) : "Not at this pace yet",
            to: { name: "worth" },
            big: true,
          });
        if (recap && recap.change !== undefined)
          tiles.push({
            key: "recap",
            title: `${monthName(recap.month).split(" ")[0]} recap`,
            sub: `Net worth ${recap.change >= 0 ? "up" : "down"} ${fmt(Math.abs(recap.change))}${recap.bestYet ? ", best yet" : ""}`,
            to: { name: "recap", month: recap.month },
          });
        return (
          <section className="ow-tiles">
            {tiles.map((t) => (
              <button key={t.key} className={`ow-tile ${t.warn ? "warn" : ""}`} onClick={() => go(t.to)}>
                <span className="t">{t.title}</span>
                {t.big ? <span className="serif tab" style={{ fontSize: 24, lineHeight: 1.05 }}>{t.sub}</span> : <small className="tab">{t.sub}</small>}
              </button>
            ))}
          </section>
        );
      })()}

      {(rest.length > 0 || mf.captured.length > 0) && (
        <section>
          {!all && (
            <button className="ow-link-card" onClick={() => setAll(true)} aria-expanded={false}>
              <span className="grow" style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 500 }}>
                  {rest.length > 0 ? `${rest.length} more ${rest.length === 1 ? "move" : "moves"} waiting` : `${mf.captured.length} captured`}
                </span>
                <small className="ow-ellipsis">{rest.length > 0 ? rest.map((o) => o.title).join(" · ") : "See what you've done"}</small>
              </span>
              {restYearly > 0 && <span className="tab" style={{ fontWeight: 600 }}>+{fmt(restYearly)}</span>}
              <Ico name="chev" />
            </button>
          )}
          {all && rest.length > 0 && <div className="ow-section-title"><span>Also waiting</span></div>}
          {all && rest.map((o) => (
            <button key={o.key} className="ow-row" onClick={() => go({ name: "move", key: o.key })}>
              <span className="l"><span>{o.title}</span><small>{o.held ? "Once your month balances" : o.effort}{o.cadence === "one_time" ? " · once" : ""}</small></span>
              <span className="r tab">+{fmt(o.amount)}</span>
            </button>
          ))}
          {all && mf.captured.length > 0 && <div className="ow-section-title" style={{ paddingTop: 20 }}><span>Captured</span></div>}
          {all && mf.captured.map((o) => (
            <div key={o.key} className="ow-row">
              <span className="check"><span style={{ color: "var(--accent)" }}><Ico name="check" stroke={2.2} /></span>{o.title}</span>
              <span className="r soft tab">{fmt(o.amount)}</span>
            </div>
          ))}
        </section>
      )}

      {mf.info.filter((i) => i.key === "withholding").map((i) => (
        <details key={i.key} className="ow-disclose">
          <summary><span>{i.title}</span><Ico name="chev" /></summary>
          <p className="ow-info" style={{ margin: "4px 0 0" }}>{i.detail}</p>
        </details>
      ))}

      {mf.warnings.length > 0 && (
        <details className="ow-disclose">
          <summary><span>About these figures</span><Ico name="chev" /></summary>
          <ul>{mf.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </details>
      )}
    </>
  );
}

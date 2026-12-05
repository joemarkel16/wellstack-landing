import { useState } from "react";
import { planKey, STATES, stateKey } from "../engine/forgotten";
import { FORGOTTEN_SOURCES } from "../engine/reference";
import type { PastEmployer, SearchResult } from "../engine/types";
import { uid } from "../engine/types";
import { fmt, type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

const SRC = FORGOTTEN_SOURCES.value;
const host = (u: string) => u.replace(/^https:\/\/(www\.)?/, "");

function Outbound({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="ow-btn ghost sm" href={href} target="_blank" rel="noopener noreferrer">
      {children} <Ico name="arrow" size={14} />
    </a>
  );
}

/** Record what an official search showed: nothing, or an amount. */
function ResultForm({ onSave, foundLabel }: { onSave: (found: number) => void; foundLabel: string }) {
  const [mode, setMode] = useState<"ask" | "amount">("ask");
  const [amt, setAmt] = useState("");
  const n = Number(amt.replace(/[$,\s]/g, ""));
  if (mode === "ask") {
    return (
      <div className="ow-result">
        <span className="muted">What did the search show?</span>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ow-btn ghost sm" onClick={() => onSave(0)}>Nothing</button>
          <button className="ow-btn sm" onClick={() => setMode("amount")}>{foundLabel}</button>
        </div>
      </div>
    );
  }
  return (
    <form className="ow-result" onSubmit={(e) => { e.preventDefault(); if (n > 0) onSave(n); }}>
      <label className="muted" htmlFor={`amt-${foundLabel}`}>Total it showed, in dollars</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input id={`amt-${foundLabel}`} className="ow-input" style={{ height: 44, fontSize: 17 }} inputMode="decimal" autoFocus placeholder="$212" value={amt} onChange={(e) => setAmt(e.target.value)} />
        <button className="ow-btn sm" type="submit" disabled={!(n > 0 && n < 1e8)}>Save</button>
      </div>
    </form>
  );
}

const statusOf = (r: SearchResult, today: string, claimed = false) =>
  r.found && r.found > 0 ? `${claimed ? "Claimed" : "Found"} ${fmt(r.found)}` : r.searchedAt ? (r.found === 0 ? `Nothing on ${new Date(r.searchedAt + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: r.searchedAt.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" })}` : "Searched") : "Not searched yet";

export function Forgotten({ m, go }: { m: Model; go: Go }) {
  const { profile, today, update, mf } = m;
  const { places, employers } = profile.forgotten;
  const [addState, setAddState] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [job, setJob] = useState({ name: "", left: "" });
  const due = new Set(mf.searches.map((s) => s.ref));

  const setForgotten = (fn: (f: typeof profile.forgotten) => typeof profile.forgotten) => update((p) => ({ ...p, forgotten: fn(p.forgotten) }));
  const savePlace = (code: string, found: number) => {
    setForgotten((f) => ({ ...f, places: f.places.map((x) => (x.code === code ? { code, searchedAt: today, found } : x)) }));
    setOpen(null);
    if (found > 0) go({ name: "move", key: stateKey(code, today) });
  };
  const saveJob = (id: string, found: number) => {
    setForgotten((f) => ({ ...f, employers: f.employers.map((x) => (x.id === id ? { ...x, searchedAt: today, found } : x)) }));
    setOpen(null);
    if (found > 0) go({ name: "move", key: planKey(id) });
  };
  const remove = (kind: "place" | "job", id: string) =>
    setForgotten((f) => (kind === "place" ? { ...f, places: f.places.filter((x) => x.code !== id) } : { ...f, employers: f.employers.filter((x) => x.id !== id) }));

  const foundOpen = mf.open.filter((o) => o.code === "F7");
  const foundDone = mf.captured.filter((o) => o.code === "F7");
  const done = new Set(foundDone.map((o) => o.key));

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "home" })} />
      </header>
      <section className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="ow-h1">Forgotten money</h1>
        <p className="soft">
          Old paychecks, deposits and refunds end up with the state when they can't reach you. Retirement savings get left behind at old jobs.
          Both are still yours. Searching is free, and so is claiming.
        </p>
        <p className="ow-info">We only count what an official search shows you. Never pay a “finder” for money a state will return for free.</p>
      </section>

      {(foundOpen.length > 0 || foundDone.length > 0) && (
        <section>
          <div className="ow-section-title"><span>Found</span></div>
          {foundOpen.map((o) => (
            <button key={o.key} className="ow-row" onClick={() => go({ name: "move", key: o.key })}>
              <span className="l"><span>{o.title}</span><small>Waiting to be claimed</small></span>
              <span className="r tab">+{fmt(o.amount)}</span>
            </button>
          ))}
          {foundDone.map((o) => (
            <div key={o.key} className="ow-row">
              <span className="check"><span style={{ color: "var(--accent)" }}><Ico name="check" /></span>{o.title}</span>
              <span className="r soft tab">{fmt(o.amount)}</span>
            </div>
          ))}
        </section>
      )}

      <section>
        <div className="ow-section-title"><span>Places you've lived or worked</span></div>
        {places.length === 0 && <p className="muted" style={{ padding: "4px 0 8px" }}>Add every state you've had an address or a job in, including college.</p>}
        {places.map((s) => (
          <div key={s.code} className="ow-item">
            <div className="ow-row" style={{ borderBottom: 0 }}>
              <span className="l">
                <span>{STATES[s.code] ?? s.code}</span>
                <small>{statusOf(s, today, done.has(stateKey(s.code, s.searchedAt)))}{due.has(s.code) && s.searchedAt ? " · worth searching again" : ""}</small>
              </span>
              {(due.has(s.code) || open === s.code) ? (
                <button className="ow-btn ghost sm" aria-expanded={open === s.code} onClick={() => setOpen(open === s.code ? null : s.code)}>
                  {open === s.code ? "Close" : "Search"}
                </button>
              ) : (
                <button className="ow-textlink" onClick={() => remove("place", s.code)} aria-label={`Remove ${STATES[s.code]}`}>Remove</button>
              )}
            </div>
            {open === s.code && (
              <div className="ow-card" style={{ marginBottom: 12 }}>
                <ol className="ow-mini-steps">
                  <li>Search your name (and any past names) on the multi-state search, which covers most states. If {STATES[s.code]} isn't listed there, use its own program from the official directory.</li>
                  <li>Come back and record what it showed.</li>
                </ol>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Outbound href={SRC.multiStateSearch}>{host(SRC.multiStateSearch)}</Outbound>
                  <Outbound href={SRC.stateDirectory}>State directory</Outbound>
                </div>
                <ResultForm foundLabel="Found money" onSave={(n) => savePlace(s.code, n)} />
              </div>
            )}
          </div>
        ))}
        <form
          style={{ display: "flex", gap: 8, paddingTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!addState || places.some((p) => p.code === addState)) return;
            setForgotten((f) => ({ ...f, places: [...f.places, { code: addState }] }));
            setOpen(addState);
            setAddState("");
          }}
        >
          <label className="sr" htmlFor="ow-add-state">Add a state</label>
          <select id="ow-add-state" className="ow-input" style={{ height: 44, fontSize: 16 }} value={addState} onChange={(e) => setAddState(e.target.value)}>
            <option value="">Add a state…</option>
            {Object.entries(STATES).filter(([c]) => !places.some((p) => p.code === c)).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
          <button className="ow-btn sm" type="submit" disabled={!addState}>Add</button>
        </form>
      </section>

      <section>
        <div className="ow-section-title"><span>Past jobs</span></div>
        {employers.length === 0 && <p className="muted" style={{ padding: "4px 0 8px" }}>Any job where you might have been enrolled in a 401(k) or 403(b), even for a few months.</p>}
        {employers.map((e: PastEmployer) => {
          const todo = due.has(e.id);
          return (
            <div key={e.id} className="ow-item">
              <div className="ow-row" style={{ borderBottom: 0 }}>
                <span className="l">
                  <span>{e.name}</span>
                  <small>{e.leftYear ? `Left in ${e.leftYear} · ` : ""}{statusOf(e, today, done.has(planKey(e.id)))}</small>
                </span>
                {todo || open === e.id ? (
                  <button className="ow-btn ghost sm" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "Close" : "Look"}</button>
                ) : (
                  <button className="ow-textlink" onClick={() => remove("job", e.id)} aria-label={`Remove ${e.name}`}>Remove</button>
                )}
              </div>
              {open === e.id && (
                <div className="ow-card" style={{ marginBottom: 12 }}>
                  <ol className="ow-mini-steps">
                    <li>Search the Department of Labor's Retirement Savings Lost and Found. It finds plans that owe you money and who runs them; it doesn't show balances.</li>
                    <li>Or check an old W-2 (box 12, codes D or E mean you contributed) and call the plan administrator on an old statement.</li>
                    <li>Record the balance they confirm.</li>
                  </ol>
                  <Outbound href={SRC.retirementLostAndFound}>Lost and Found</Outbound>
                  <ResultForm foundLabel="Found a balance" onSave={(n) => saveJob(e.id, n)} />
                </div>
              )}
            </div>
          );
        })}
        <form
          style={{ display: "flex", gap: 8, paddingTop: 10 }}
          onSubmit={(ev) => {
            ev.preventDefault();
            const name = job.name.trim();
            if (!name) return;
            const y = Number(job.left);
            const id = uid();
            setForgotten((f) => ({ ...f, employers: [...f.employers, { id, name, ...(y > 1950 && y <= Number(today.slice(0, 4)) ? { leftYear: y } : {}) }] }));
            setJob({ name: "", left: "" });
            setOpen(id);
          }}
        >
          <label className="sr" htmlFor="ow-job">Employer name</label>
          <input id="ow-job" className="ow-input" style={{ height: 44, fontSize: 16, flex: 2 }} placeholder="Employer" value={job.name} maxLength={80} onChange={(e) => setJob({ ...job, name: e.target.value })} />
          <label className="sr" htmlFor="ow-job-year">Year you left</label>
          <input id="ow-job-year" className="ow-input" style={{ height: 44, fontSize: 16, flex: 1, minWidth: 0 }} placeholder="Year left" inputMode="numeric" value={job.left} maxLength={4} onChange={(e) => setJob({ ...job, left: e.target.value })} />
          <button className="ow-btn sm" type="submit" disabled={!job.name.trim()}>Add</button>
        </form>
      </section>
      <p className="muted" style={{ fontSize: 12 }}>
        Searches happen on the official sites, not in Owed: we never see your search or send your name anywhere. What you record here stays in your encrypted vault.
      </p>
    </>
  );
}

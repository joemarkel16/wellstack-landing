import { useState } from "react";
import { applyNewJob, jobChangeChecklist, startJobChange, type ChecklistItem } from "../engine/jobChange";
import type { JobChange as JC } from "../engine/types";
import { fmt, type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

type Side = "leaving" | "joining";
const parse = (s: string) => {
  const n = Number(s.replace(/[$,%\s]/g, ""));
  return s.trim() === "" || !Number.isFinite(n) || n < 0 ? undefined : n;
};

/**
 * Changing jobs: a few facts about the old job and the new one, the money at stake (F15, shown
 * as moves), and a checklist for before the last day and after the first. Everything typed here
 * stays in the vault.
 */
export function JobChange({ m, go, toast }: { m: Model; go: Go; toast: (t: string) => void }) {
  const { profile, update, today, mf } = m;
  const jc = profile.jobChange;
  const set = (side: Side, patch: Partial<JC["leaving"]> | Partial<JC["joining"]>) =>
    update((p) => (p.jobChange ? { ...p, jobChange: { ...p.jobChange, [side]: { ...p.jobChange[side], ...patch } } } : p));

  if (!jc)
    return (
      <>
        <header className="ow-head">
          <Back onClick={() => go({ name: "you" })} label="You" />
        </header>
        <h1 className="ow-h1">Changing jobs</h1>
        <p className="muted">
          Leaving a job is when money slips away most easily: match that vests a few weeks after you go, an FSA balance that's lost on your last day, a new plan that
          enrolls you below its match. Tell us a little about both jobs and we'll show what's at stake and what to do before and after.
        </p>
        <button className="ow-btn block" onClick={() => update((p) => ({ ...p, jobChange: startJobChange(today) }))}>
          I'm changing jobs
        </button>
      </>
    );

  const items = jobChangeChecklist(profile);
  const stake = mf.open.filter((o) => o.code === "F15");
  const kept = mf.captured.filter((o) => o.code === "F15");
  const toggle = (id: string) =>
    update((p) => {
      if (!p.jobChange) return p;
      const done = p.jobChange.done.includes(id) ? p.jobChange.done.filter((d) => d !== id) : [...p.jobChange.done, id];
      return { ...p, jobChange: { ...p.jobChange, done } };
    });
  const apply = () => {
    update((p) => applyNewJob(p, today));
    toast(`Switched to ${jc.joining.employer || "the new job"}. Your old plan stays in Worth.`);
  };
  const finish = () => {
    update((p) => ({ ...p, jobChange: undefined }));
    go({ name: "you" });
  };

  const list = (when: ChecklistItem["when"]) =>
    items
      .filter((i) => i.when === when)
      .map((i) =>
        i.action === "apply" ? (
          <div key={i.id} className="ow-jc-item">
            <span className="l">
              <span>{i.title}</span>
              <small>{i.detail}</small>
            </span>
            {i.done ? (
              <span className="ow-badge">Done</span>
            ) : (
              <button className="ow-btn sm" onClick={apply} disabled={!jc.joining.employer?.trim()}>Switch</button>
            )}
          </div>
        ) : (
          <div key={i.id} className="ow-jc-item">
            <span className="l">
              <label htmlFor={`jc-${i.id}`}>{i.title}</label>
              <small id={`jc-${i.id}-d`}>{i.detail}</small>
            </span>
            <input id={`jc-${i.id}`} type="checkbox" className="ow-tick" aria-describedby={`jc-${i.id}-d`} checked={i.done} onChange={() => toggle(i.id)} />
          </div>
        ),
      );

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "you" })} label="You" />
      </header>
      <h1 className="ow-h1">Changing jobs</h1>

      {(stake.length > 0 || kept.length > 0) && (
        <section>
          <div className="ow-section-title"><span>Money at stake</span></div>
          {stake.map((o) => (
            <button key={o.key} className="ow-row" onClick={() => go({ name: "move", key: o.key })}>
              <span className="l"><span>{o.title}</span><small>{o.effort} · one-time</small></span>
              <span className="r tab">{fmt(o.amount)}</span>
            </button>
          ))}
          {kept.map((o) => (
            <div key={o.key} className="ow-row">
              <span className="check"><span style={{ color: "var(--accent)" }}><Ico name="check" stroke={2.2} /></span>{o.title}</span>
              <span className="r tab">{fmt(o.amount)}</span>
            </div>
          ))}
        </section>
      )}

      <fieldset className="ow-jc-form" disabled={!!jc.appliedAt}>
        <legend className="ow-section-title"><span>The job you're leaving</span></legend>
        <Text id="l-emp" label="Employer" value={jc.leaving.employer} onSave={(v) => set("leaving", { employer: v })} />
        <DateField id="l-last" label="Last day" value={jc.leaving.lastDay} onSave={(v) => set("leaving", { lastDay: v })} />
        <Num id="l-unvested" label="Match not yet vested, $" hint="On your plan's site as the difference between your balance and vested balance." value={jc.leaving.unvestedMatch} onSave={(v) => set("leaving", { unvestedMatch: v })} />
        {(jc.leaving.unvestedMatch ?? 0) > 0 && (
          <DateField id="l-vest" label="Date the next part vests" value={jc.leaving.vestDate} onSave={(v) => set("leaving", { vestDate: v })} />
        )}
        <Num id="l-fsa" label="Health FSA left to spend, $" hint="Enter 0 if you don't have one." value={jc.leaving.fsaBalance} onSave={(v) => set("leaving", { fsaBalance: v })} />
        <Num id="l-plan" label="401(k) balance there, $" value={jc.leaving.oldPlanBalance} onSave={(v) => set("leaving", { oldPlanBalance: v })} />
      </fieldset>

      <fieldset className="ow-jc-form" disabled={!!jc.appliedAt}>
        <legend className="ow-section-title"><span>The new job</span></legend>
        <Text id="j-emp" label="Employer" value={jc.joining.employer} onSave={(v) => set("joining", { employer: v })} />
        <DateField id="j-start" label="Start date" value={jc.joining.startDate} onSave={(v) => set("joining", { startDate: v })} />
        <Num id="j-sal" label="Yearly salary, $" value={jc.joining.salary} onSave={(v) => set("joining", { salary: v })} />
        <div className="ow-jc-pair">
          <Num id="j-rate" label="Match, % of what you put in" value={jc.joining.matchRate === undefined ? undefined : Math.round(jc.joining.matchRate * 100)} onSave={(v) => set("joining", { matchRate: v === undefined ? undefined : Math.min(v, 400) / 100 })} />
          <Num id="j-upto" label="On up to, % of pay" value={jc.joining.matchUpToPct} onSave={(v) => set("joining", { matchUpToPct: v === undefined ? undefined : Math.min(v, 100) })} />
        </div>
        <small className="muted" style={{ fontSize: 13, marginTop: -6 }}>A plan that adds 50 cents per dollar on up to 6% of pay is 50 and 6.</small>
        <Num id="j-auto" label="Automatic enrollment rate, %" hint="Leave blank if they don't enroll you automatically." value={jc.joining.autoEnrollPct} onSave={(v) => set("joining", { autoEnrollPct: v === undefined ? undefined : Math.min(v, 100) })} />
        <div className="ow-jc-item">
          <span className="l"><label htmlFor="j-hsa">The new job offers an HSA</label><small id="j-hsa-d">Usually alongside a high-deductible health plan.</small></span>
          <input id="j-hsa" type="checkbox" className="ow-tick" aria-describedby="j-hsa-d" checked={!!jc.joining.hsaOffered} onChange={(e) => set("joining", { hsaOffered: e.target.checked })} />
        </div>
      </fieldset>

      <section>
        <div className="ow-section-title"><span>Before your last day</span></div>
        {list("before")}
      </section>
      <section>
        <div className="ow-section-title"><span>After you start</span></div>
        {list("after")}
      </section>

      <p className="ow-info">General information about how plans and benefits usually work. Your plan documents and HR have the final word; we don't advise on whether or when to change jobs.</p>
      {jc.appliedAt ? (
        <button className="ow-btn ghost block" onClick={finish}>I'm settled in. Close this</button>
      ) : (
        <button className="ow-btn ghost block" onClick={finish}>I'm not changing jobs after all</button>
      )}
    </>
  );
}

function Text({ id, label, value, onSave }: { id: string; label: string; value?: string; onSave: (v: string | undefined) => void }) {
  const [v, setV] = useState(value ?? "");
  return (
    <div className="ow-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="ow-input ow-jc-input" maxLength={80} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== (value ?? "") && onSave(v.trim() || undefined)} />
    </div>
  );
}

function DateField({ id, label, value, onSave }: { id: string; label: string; value?: string; onSave: (v: string | undefined) => void }) {
  return (
    <div className="ow-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="date" className="ow-input ow-jc-input" value={value ?? ""} onChange={(e) => onSave(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : undefined)} />
    </div>
  );
}

function Num({ id, label, hint, value, onSave }: { id: string; label: string; hint?: string; value?: number; onSave: (v: number | undefined) => void }) {
  const [v, setV] = useState(value === undefined ? "" : String(value));
  const commit = () => {
    const n = parse(v);
    if (n !== value) onSave(n === undefined ? undefined : Math.min(n, 1e7));
  };
  return (
    <div className="ow-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="ow-input ow-jc-input" inputMode="decimal" value={v} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => setV(e.target.value)} onBlur={commit} />
      {hint && <small id={`${id}-hint`} className="muted" style={{ fontSize: 13 }}>{hint}</small>}
    </div>
  );
}

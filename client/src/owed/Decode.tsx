import { useMemo, useState, type ChangeEvent } from "react";
import { moneyFound } from "../engine/moneyFound";
import { alreadyInPlace, applyStub, readPayStub, saveStub, stubFacts, type Found, type PayStub, type StubFacts } from "../engine/payStub";
import { fmt, type Model } from "./model";
import { Back } from "./ui";
import type { Go } from "./OwedApp";

type Key = "grossAnnual" | "monthlyNet" | "contributionPct" | "employerHsaAnnual";
const FIELDS: { key: Key; label: string; unit: "$" | "%"; now: (m: Model) => number }[] = [
  { key: "grossAnnual", label: "Yearly pay before tax", unit: "$", now: (m) => m.profile.income.grossAnnual },
  { key: "monthlyNet", label: "Take-home pay a month", unit: "$", now: (m) => m.profile.income.monthlyNet },
  { key: "contributionPct", label: "Your 401(k) contribution", unit: "%", now: (m) => m.profile.retirement.contributionPct },
  { key: "employerHsaAnnual", label: "Employer HSA deposit a year", unit: "$", now: (m) => m.profile.benefits.employerHsaAnnual },
];

const show = (unit: "$" | "%", v: number) => (unit === "$" ? fmt(v) : `${v}%`);

/**
 * Read a pay stub on this device and fill in the numbers Owed needs. Nothing is uploaded: the
 * PDF is read in the browser, and only the numbers the user accepts go into the vault.
 */
export function Decode({ m, go, toast }: { m: Model; go: Go; toast: (t: string) => void }) {
  const [stage, setStage] = useState<"pick" | "paste" | "reading" | "review">("pick");
  const [stub, setStub] = useState<PayStub>();
  const [error, setError] = useState<string>();
  const [pasted, setPasted] = useState("");

  const read = (text: string) => {
    const s = readPayStub(text);
    setStub(s);
    setError(undefined);
    setStage("review");
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setStage("reading");
    try {
      const { pdfText } = await import("./pdfText");
      const text = await pdfText(f);
      if (text.replace(/\s/g, "").length < 20) {
        setError("This PDF has no text in it, so it's probably a scan. Photos and scans aren't supported yet: paste the text, or type the numbers in Your numbers.");
        setStage("pick");
        return;
      }
      read(text);
    } catch {
      setError("We couldn't open that file. Is it a PDF? A password-protected PDF can't be read.");
      setStage("pick");
    }
  };

  if (stage === "review" && stub) return <Review m={m} go={go} toast={toast} stub={stub} again={() => setStage("pick")} />;

  return (
    <>
      <Back onClick={() => go({ name: "home" })} label="Found" />
      <h1 className="ow-h1">Read a pay stub</h1>
      <p className="muted" style={{ margin: 0 }}>
        Pick the PDF from your payroll site. It's read on this phone and never uploaded. You check every number before it's used.
      </p>
      {stage === "reading" && <p role="status">Reading…</p>}
      {error && <p role="alert" className="ow-info" style={{ margin: 0 }}>{error}</p>}
      {stage === "paste" ? (
        <form className="ow-field" onSubmit={(e) => { e.preventDefault(); if (pasted.trim()) read(pasted); }}>
          <label htmlFor="stub-text">Pay stub text</label>
          <textarea id="stub-text" className="ow-input" rows={10} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"Gross pay  2,384.62  54,846.26\nNet pay  1,795.25 …"} style={{ height: "auto", padding: 12, fontFamily: "var(--mono)", fontSize: 13 }} />
          <button className="ow-btn block" type="submit" disabled={!pasted.trim()}>Read it</button>
          <button className="ow-btn ghost block" type="button" onClick={() => setStage("pick")}>Back</button>
        </form>
      ) : (
        <div className="ow-actions">
          <label className="ow-btn block" style={{ cursor: "pointer" }}>
            Choose a PDF
            <input type="file" accept="application/pdf,.pdf" onChange={onFile} className="sr" />
          </label>
          <button className="ow-btn ghost block" onClick={() => setStage("paste")}>Paste the text instead</button>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Offer letters and benefits guides come next.</p>
    </>
  );
}

function Review({ m, go, toast, stub, again }: { m: Model; go: Go; toast: (t: string) => void; stub: PayStub; again: () => void }) {
  const facts = useMemo(() => stubFacts(stub), [stub]);
  const found = FIELDS.filter((f) => facts[f.key]);
  const [vals, setVals] = useState<Record<Key, string>>(() => Object.fromEntries(found.map((f) => [f.key, String(facts[f.key]!.value)])) as Record<Key, string>);
  const [use, setUse] = useState<Record<Key, boolean>>(() => Object.fromEntries(found.map((f) => [f.key, true])) as Record<Key, boolean>);

  const accepted: StubFacts = {};
  for (const f of found) {
    const n = Number(vals[f.key]?.replace(/[$,%\s]/g, ""));
    if (use[f.key] && Number.isFinite(n) && n >= 0 && (f.unit === "$" || n <= 100)) accepted[f.key] = { ...facts[f.key]!, value: n };
  }
  if (facts.hsaOpened && !m.profile.benefits.hsaOpened) accepted.hsaOpened = facts.hsaOpened;

  const next = applyStub(m.profile, accepted);
  const after = useMemo(() => moneyFound(next, m.today), [JSON.stringify(next), m.today]);
  const before = m.mf;
  const changed = after.open.filter((o) => {
    const b = before.open.find((x) => x.key === o.key);
    return !b || Math.round(b.amount) !== Math.round(o.amount);
  });
  const gone = before.open.filter((o) => !after.open.some((x) => x.key === o.key));
  const already = alreadyInPlace(m.profile, accepted, m.today);

  if (!found.length) {
    return (
      <>
        <Back onClick={again} />
        <h1 className="ow-h1">We couldn't find pay numbers in this</h1>
        <p className="muted" style={{ margin: 0 }}>
          We look for lines like “Gross pay”, “Net pay” and “401(k)”. If this is a pay stub, paste its text instead, or type the numbers in Your numbers.
        </p>
        <button className="ow-btn block" onClick={again}>Try another</button>
      </>
    );
  }

  const save = () => {
    m.update((p) => saveStub(p, accepted, m.today));
    toast("Saved the numbers from your pay stub");
    go({ name: "home" });
  };

  return (
    <>
      <Back onClick={again} />
      <h1 className="ow-h1">Here's what we read. Fix anything that's off.</h1>
      {stub.notes.map((n) => <p key={n} className="ow-info" style={{ margin: 0 }}>{n}</p>)}
      <section>
        {found.map((f) => {
          const fact = facts[f.key] as Found<number>;
          const was = f.now(m);
          return (
            <div key={f.key} className="ow-fact">
              <div className="top">
                <label htmlFor={`fact-${f.key}`}>{f.label}</label>
                <span className={`ow-tag ${fact.how === "read" ? "" : "check"}`}>{fact.how === "read" ? "Read" : "Worked out"}</span>
              </div>
              <div className="row">
                <input id={`fact-${f.key}`} className="ow-input tab" inputMode="decimal" value={vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} disabled={!use[f.key]} />
                <label className="ow-use"><input type="checkbox" checked={use[f.key]} onChange={(e) => setUse({ ...use, [f.key]: e.target.checked })} /> Use</label>
              </div>
              <small className="muted">From: {fact.line}</small>
              {was > 0 && <small className="muted">Now in Owed: {show(f.unit, was)}</small>}
            </div>
          );
        })}
        {facts.hsaOpened && !m.profile.benefits.hsaOpened && (
          <div className="ow-fact"><div className="top"><span>You have an HSA</span><span className="ow-tag">Read</span></div><small className="muted">From: {facts.hsaOpened.line}</small></div>
        )}
        {facts.employerRetirementAnnual && (
          <div className="ow-fact">
            <div className="top"><span>Your employer's 401(k) contribution</span><span className="ow-tag check">Worked out</span></div>
            <span className="tab">About {fmt(facts.employerRetirementAnnual.value)} a year</span>
            <small className="muted">From: {facts.employerRetirementAnnual.line}. Shown only; your match formula stays as you set it.</small>
          </div>
        )}
      </section>

      <section>
        <div className="ow-section-title"><span>This changes</span></div>
        {changed.length === 0 && gone.length === 0 && <p className="muted" style={{ margin: "4px 0" }}>No moves change, but your numbers will be up to date.</p>}
        {changed.map((o) => {
          const b = before.open.find((x) => x.key === o.key);
          return (
            <div key={o.key} className="ow-row">
              <span className="l"><span>{o.title}</span><small>{b ? `Was ${fmt(b.amount)}` : "New"}</small></span>
              <span className="r tab">+{fmt(o.amount)}</span>
            </div>
          );
        })}
        {gone.map((o) => (
          <div key={o.key} className="ow-row">
            <span className="l"><span>{o.title}</span><small>{already.includes(o.key) ? "Already in place, so not counted as found" : "No longer applies"}</small></span>
            <span className="r soft tab">{fmt(o.amount)}</span>
          </div>
        ))}
      </section>
      <div className="ow-actions">
        <button className="ow-btn block" onClick={save} disabled={!Object.keys(accepted).length}>Looks right, use these</button>
        <button className="ow-btn ghost block" onClick={again}>Read another</button>
      </div>
    </>
  );
}

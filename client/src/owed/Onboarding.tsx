import { useState } from "react";
import { firstJobProfile, type MatchTier } from "../engine/types";
import type { Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

const MATCHES: { label: string; tiers: MatchTier[] | null }[] = [
  { label: "100% of the first 3%", tiers: [{ rate: 1, upToPct: 3 }] },
  { label: "100% of the first 4%", tiers: [{ rate: 1, upToPct: 4 }] },
  { label: "100% of the first 5%", tiers: [{ rate: 1, upToPct: 5 }] },
  { label: "100% of 3%, then 50% of the next 2%", tiers: [{ rate: 1, upToPct: 3 }, { rate: 0.5, upToPct: 5 }] },
  { label: "50% of the first 6%", tiers: [{ rate: 0.5, upToPct: 6 }] },
  { label: "No match, or not sure", tiers: null },
];

const num = (s: string) => {
  const n = Number(s.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

export function Onboarding({ m, go }: { m: Model; go: Go }) {
  const p = m.profile;
  const [step, setStep] = useState(0);
  const [net, setNet] = useState(p.income.monthlyNet ? String(p.income.monthlyNet) : "");
  const [gross, setGross] = useState(p.income.grossAnnual ? String(p.income.grossAnnual) : "");
  const [match, setMatch] = useState<number | null>(null);
  const [contrib, setContrib] = useState(String(p.retirement.contributionPct || ""));
  const [hsa, setHsa] = useState<"yes" | "no" | null>(null);
  const [hsaDeposit, setHsaDeposit] = useState("");

  const finish = (then: Parameters<Go>[0]) => {
    m.update((cur) => {
      const tiers = match !== null ? MATCHES[match].tiers : null;
      return {
        ...cur,
        income: { monthlyNet: num(net) || cur.income.monthlyNet, grossAnnual: num(gross) || cur.income.grossAnnual },
        retirement: {
          ...cur.retirement,
          ...(match !== null ? { matchTiers: tiers ?? [], employerMatchPct: 0 } : {}),
          contributionPct: contrib ? Math.min(100, num(contrib)) : cur.retirement.contributionPct,
        },
        benefits: hsa
          ? { ...cur.benefits, hsaEligible: hsa === "yes", employerHsaAnnual: hsa === "yes" ? num(hsaDeposit) : 0 }
          : cur.benefits,
        settings: { ...cur.settings, onboardedAt: m.today },
      };
    });
    go(then);
  };

  const steps = [
    {
      q: "What do you earn?",
      hint: "Rough is fine. It sizes your employer match and your buffer.",
      body: (
        <>
          <div className="ow-field">
            <label htmlFor="ob-net">Take-home pay, a month</label>
            <input id="ob-net" className="ow-input" inputMode="decimal" placeholder="$3,800" value={net} onChange={(e) => setNet(e.target.value)} />
          </div>
          <div className="ow-field">
            <label htmlFor="ob-gross">Salary before tax, a year</label>
            <input id="ob-gross" className="ow-input" inputMode="decimal" placeholder="$62,000" value={gross} onChange={(e) => setGross(e.target.value)} />
          </div>
        </>
      ),
      ok: num(net) > 0 || num(gross) > 0,
    },
    {
      q: "Does your employer match your 401(k)?",
      hint: "It's in your benefits guide, usually under “retirement plan”.",
      body: (
        <>
          <div className="ow-choices" role="radiogroup" aria-label="Employer match">
            {MATCHES.map((x, i) => (
              <button key={x.label} role="radio" aria-checked={match === i} className="ow-choice" onClick={() => setMatch(i)}>
                {x.label}
                {match === i && <Ico name="check" />}
              </button>
            ))}
          </div>
          {match !== null && MATCHES[match].tiers && (
            <div className="ow-field">
              <label htmlFor="ob-c">You put in now, percent of pay</label>
              <input id="ob-c" className="ow-input" inputMode="decimal" placeholder="2" value={contrib} onChange={(e) => setContrib(e.target.value)} />
            </div>
          )}
        </>
      ),
      ok: match !== null,
    },
    {
      q: "Is your health plan HSA-eligible?",
      hint: "Many employers deposit money into an HSA, but only once you open one.",
      body: (
        <>
          <div className="ow-choices" role="radiogroup" aria-label="HSA">
            {(["yes", "no"] as const).map((v) => (
              <button key={v} role="radio" aria-checked={hsa === v} className="ow-choice" onClick={() => setHsa(v)}>
                {v === "yes" ? "Yes" : "No, or not sure"}
                {hsa === v && <Ico name="check" />}
              </button>
            ))}
          </div>
          {hsa === "yes" && (
            <div className="ow-field">
              <label htmlFor="ob-h">Employer deposit, a year (0 if none)</label>
              <input id="ob-h" className="ow-input" inputMode="decimal" placeholder="$500" value={hsaDeposit} onChange={(e) => setHsaDeposit(e.target.value)} />
            </div>
          )}
        </>
      ),
      ok: hsa !== null,
    },
    {
      q: "Now your accounts",
      hint: "Connect them read-only, or type balances in. Either way we can't move money, and what you type never reaches us unencrypted.",
      body: (
        <div className="ow-actions">
          <button className="ow-btn block" onClick={() => finish({ name: "accounts" })}><Ico name="link" /> Connect accounts</button>
          <button className="ow-btn ghost block" onClick={() => finish({ name: "you", panel: "profile" })}>Type them in</button>
          <button className="ow-btn ghost block" onClick={() => finish({ name: "home" })}>Later</button>
        </div>
      ),
      ok: true,
    },
  ];
  const s = steps[step];

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => (step ? setStep(step - 1) : go({ name: "home" }))} />
        <span className="muted tab">{step + 1} of {steps.length}</span>
      </header>
      <div className="ow-steps" aria-hidden="true">{steps.map((_, i) => <i key={i} className={i <= step ? "on" : ""} />)}</div>
      <section key={step} className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <h1 className="ow-h1">{s.q}</h1>
        <p className="muted">{s.hint}</p>
        {s.body}
      </section>
      {step < steps.length - 1 && (
        <div className="ow-actions">
          <button className="ow-btn block" disabled={!s.ok} onClick={() => setStep(step + 1)}>Next</button>
          <button className="ow-btn ghost block" onClick={() => setStep(step + 1)}>Skip</button>
        </div>
      )}
      {step === 0 && (
        <button
          className="ow-textlink"
          onClick={() => {
            m.update((cur) => ({ ...firstJobProfile(), settings: { ...cur.settings, onboardedAt: m.today } }));
            go({ name: "home" });
          }}
        >
          Explore with sample numbers instead
        </button>
      )}
    </>
  );
}

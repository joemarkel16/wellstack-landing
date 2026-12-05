import { LineChart } from "../components/charts";
import { NumberField } from "../components/fields";
import { retirementProjection } from "../engine/advisor";
import { money, percent } from "../format";
import { useVault } from "../state/session";

export function RetirementPlanner() {
  const { profile, updateProfile } = useVault();
  const rp = retirementProjection(profile);
  const r = profile.retirement;
  const set = (patch: Partial<typeof r>) => updateProfile((p) => ({ ...p, retirement: { ...p.retirement, ...patch } }));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Retirement</p>
          <h1>{rp.targetNestEgg > 0 ? (rp.onTrack ? "You're on track." : `${money(rp.monthlyGap)}/mo away from on track.`) : "Plan your retirement"}</h1>
          <p className="muted">All figures are in today's dollars, using a {percent(rp.realReturn, 1)} real (after-inflation) return and the 4% withdrawal rule.</p>
        </div>
      </header>

      <section className="grid-3">
        <div className="stat">
          <span className="stat-label">Projected at {profile.about.retirementAge}</span>
          <span className="stat-value">{money(rp.projectedNestEgg, { compact: true })}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Target nest egg</span>
          <span className="stat-value">{money(rp.targetNestEgg, { compact: true })}</span>
          <span className="stat-sub">({money(r.desiredAnnualSpend)} − {money(r.guaranteedIncome)}) ÷ 4%</span>
        </div>
        <div className="stat">
          <span className="stat-label">Saving rate (incl. match)</span>
          <span className="stat-value">{percent(rp.savingsRate, 1)}</span>
          <span className="stat-sub">{money(rp.monthlyContribution)}/mo · benchmark 15%</span>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Projected balance</h2>
        </div>
        <LineChart
          ariaLabel="Projected retirement balance by age compared with target"
          x={rp.series.map((s) => s.age)}
          formatX={(a) => `Age ${a}`}
          formatY={(v) => money(v, { compact: true })}
          formatValue={(v) => money(v)}
          series={[
            { key: "proj", label: "Projected", color: "var(--series-1)", values: rp.series.map((s) => s.balance) },
            { key: "target", label: "Target", color: "var(--series-2)", values: rp.series.map((s) => s.target), dashed: true },
          ]}
        />
      </section>

      <section className="card">
        <h2>Assumptions</h2>
        <div className="form-grid">
          <NumberField label="Your contribution (% of salary)" suffix="%" value={r.contributionPct} max={100} step={0.5} onChange={(contributionPct) => set({ contributionPct })} />
          <NumberField label="Employer match up to (% of salary)" suffix="%" value={r.employerMatchPct} max={100} step={0.5} onChange={(employerMatchPct) => set({ employerMatchPct })} />
          <NumberField label="Other retirement saving (monthly)" prefix="$" value={r.otherMonthly} onChange={(otherMonthly) => set({ otherMonthly })} hint="IRA or other accounts." />
          <NumberField label="Desired retirement spending (yearly)" prefix="$" value={r.desiredAnnualSpend} onChange={(desiredAnnualSpend) => set({ desiredAnnualSpend })} hint="In today's dollars." />
          <NumberField label="Guaranteed income (yearly)" prefix="$" value={r.guaranteedIncome} onChange={(guaranteedIncome) => set({ guaranteedIncome })} hint="Pension, Social Security estimate." />
          <NumberField label="Expected return (yearly)" suffix="%" value={r.expectedReturnPct} min={-5} max={20} step={0.1} onChange={(expectedReturnPct) => set({ expectedReturnPct })} />
          <NumberField label="Inflation (yearly)" suffix="%" value={r.inflationPct} min={0} max={15} step={0.1} onChange={(inflationPct) => set({ inflationPct })} />
        </div>
        <p className="muted small">
          Projections assume steady returns and contributions; real markets vary year to year. Treat these as a planning range, not a
          promise.
        </p>
      </section>
    </div>
  );
}

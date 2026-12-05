import { useMemo } from "react";
import { LineChart } from "../components/charts";
import { NumberField } from "../components/fields";
import { retirementOutlook, TARGET_SUCCESS } from "../engine/advisor";
import { money, percent } from "../format";
import { useVault } from "../state/session";

export function RetirementPlanner() {
  const { profile, updateProfile } = useVault();
  const rp = useMemo(() => retirementOutlook(profile), [profile]);
  const r = profile.retirement;
  const set = (patch: Partial<typeof r>) => updateProfile((p) => ({ ...p, retirement: { ...p.retirement, ...patch } }));
  const { sim } = rp;
  const ready = r.desiredAnnualSpend > 0 && rp.yearsToRetirement > 0;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Retirement</p>
          <h1>
            {ready
              ? `Your money lasts to ${r.planToAge} in ${percent(sim.successProbability)} of simulated markets.`
              : "Plan your retirement"}
          </h1>
          <p className="muted">
            Tested against every US market history from {sim.source.firstYear} to {sim.source.lastYear} (stocks, bonds and inflation),
            in today's dollars. A plan counts as on track at {percent(TARGET_SUCCESS)} or better.
          </p>
        </div>
      </header>

      <section className="grid-3">
        <div className="stat">
          <span className="stat-label">Chance money lasts to {r.planToAge}</span>
          <span className="stat-value">{ready ? percent(sim.successProbability) : "—"}</span>
          <span className="stat-sub">{sim.paths.toLocaleString()} simulated paths (5-year blocks of real history)</span>
        </div>
        <div className="stat">
          <span className="stat-label">Actual US start years that worked</span>
          <span className="stat-value">{ready ? percent(sim.historicalSuccess) : "—"}</span>
          <span className="stat-sub">
            {ready && sim.worstCohorts[0]?.depletedAtAge
              ? `Worst: starting in ${sim.worstCohorts[0].startYear}, money ran out at ${sim.worstCohorts[0].depletedAtAge}`
              : "Each year since 1928 as a starting point"}
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">To reach {percent(TARGET_SUCCESS)}</span>
          <span className="stat-value">
            {!ready ? "—" : rp.onTrack ? "On track" : Number.isFinite(rp.monthlyGap) ? `+${money(rp.monthlyGap)}/mo` : "Not by saving alone"}
          </span>
          <span className="stat-sub">
            Saving {percent(rp.savingsRate, 1)} of gross incl. match ({money(rp.monthlyContribution)}/mo)
          </span>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Range of outcomes</h2>
          <span className="muted">Balance in today's dollars</span>
        </div>
        <LineChart
          ariaLabel="Retirement balance by age: 10th, 50th and 90th percentile of simulated outcomes"
          x={sim.bands.map((b) => b.age)}
          formatX={(a) => `Age ${a}`}
          formatY={(v) => money(v, { compact: true })}
          formatValue={(v) => money(v)}
          series={[
            { key: "p90", label: "Good markets (90th)", color: "var(--series-3)", values: sim.bands.map((b) => b.p90), dashed: true },
            { key: "p50", label: "Typical (median)", color: "var(--series-1)", values: sim.bands.map((b) => b.p50) },
            { key: "p10", label: "Poor markets (10th)", color: "var(--series-2)", values: sim.bands.map((b) => b.p10) },
          ]}
        />
        <p className="muted small">
          Median balance at {profile.about.retirementAge}: {money(sim.atRetirement.p50)} (10th–90th percentile {money(sim.atRetirement.p10)} –{" "}
          {money(sim.atRetirement.p90)}). For reference, the 4% rule of thumb would suggest {money(rp.ruleOfThumbNestEgg)}.
        </p>
      </section>

      <section className="card">
        <h2>Your assumptions</h2>
        <div className="form-grid">
          <NumberField label="Your contribution (% of salary)" suffix="%" value={r.contributionPct} max={100} step={0.5} onChange={(contributionPct) => set({ contributionPct })} />
          <NumberField label="Employer match up to (% of salary)" suffix="%" value={r.employerMatchPct} max={100} step={0.5} onChange={(employerMatchPct) => set({ employerMatchPct })} />
          <NumberField label="Other retirement saving (monthly)" prefix="$" value={r.otherMonthly} onChange={(otherMonthly) => set({ otherMonthly })} hint="IRA or other accounts." />
          <NumberField label="Desired retirement spending (yearly)" prefix="$" value={r.desiredAnnualSpend} onChange={(desiredAnnualSpend) => set({ desiredAnnualSpend })} hint="In today's dollars." />
          <NumberField label="Guaranteed income (yearly)" prefix="$" value={r.guaranteedIncome} onChange={(guaranteedIncome) => set({ guaranteedIncome })} hint="Pension, Social Security estimate." />
          <NumberField
            label="Your current stock allocation"
            suffix="%"
            value={r.stockPct}
            max={100}
            onChange={(stockPct) => set({ stockPct })}
            hint="Enter what you hold today; the rest is treated as Treasury bonds. WellStack doesn't recommend an allocation."
          />
          <NumberField label="Plan for money to last to age" value={r.planToAge} min={60} max={110} onChange={(planToAge) => set({ planToAge })} />
        </div>
        <p className="muted small">
          Past returns don't guarantee future ones. The simulation ignores taxes, fees and changes in spending over retirement; treat it as a
          range, not a promise. Data: {sim.source.name}.
        </p>
      </section>
    </div>
  );
}

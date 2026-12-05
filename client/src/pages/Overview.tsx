import { AllocationBar, Meter, ScoreRing } from "../components/charts";
import { Icon } from "../components/icons";
import type { Advice, Priority } from "../engine/advisor";
import { sampleProfile } from "../engine/types";
import { money, months, percent } from "../format";
import { useVault } from "../state/session";
import type { View } from "./AppShell";

const PRIORITY: Record<Priority, { label: string; icon: string }> = {
  critical: { label: "Urgent", icon: "alert" },
  high: { label: "Do next", icon: "flag" },
  medium: { label: "Then", icon: "trend" },
  low: { label: "Later", icon: "info" },
  done: { label: "On track", icon: "check" },
};

export function Overview({ advice, go }: { advice: Advice; go: (v: View) => void }) {
  const { profile, replaceProfile, username } = useVault();
  const { cashFlow: cf, emergency: ef, retirement: rp } = advice;
  const empty = profile.income.monthlyNet <= 0;
  const totalDebt = profile.debts.reduce((a, d) => a + d.balance, 0);
  const highInterest = advice.debt.highInterest.reduce((a, d) => a + d.balance, 0);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Overview</p>
          <h1>Hi {username}, here's your plan.</h1>
        </div>
      </header>

      {empty && (
        <section className="card onboarding">
          <div>
            <h2>Start with your numbers</h2>
            <p>
              Add your take-home pay, spending, accounts and debts. Everything is encrypted in this browser before it's saved. Want to
              look around first? Load a realistic example — you can clear it anytime.
            </p>
          </div>
          <div className="row gap">
            <button className="btn primary" onClick={() => go("profile")}>
              Enter my numbers
            </button>
            <button className="btn ghost" onClick={() => replaceProfile({ ...sampleProfile(), settings: profile.settings })}>
              Load example data
            </button>
          </div>
        </section>
      )}

      {!empty && (
        <>
          <section className="grid-overview">
            <div className="card score-card">
              <ScoreRing score={advice.score} />
              <div>
                <h2>Financial health</h2>
                <p className="muted">Cash flow, emergency cushion, high-interest debt, retirement readiness and employer match, weighted equally.</p>
              </div>
            </div>
            <Stat label="Net worth" value={money(advice.netWorth)} sub="Assets minus debts" />
            <Stat label="Monthly surplus" value={money(cf.surplus)} negative={cf.surplus < 0} sub={`${percent(cf.surplusShare)} of take-home pay`} />
            <Stat
              label="Total debt"
              value={money(totalDebt)}
              sub={highInterest > 0 ? `${money(highInterest)} at ≥8% APR` : "No high-interest debt"}
            />
            <Stat
              label="Emergency fund"
              value={Number.isFinite(ef.monthsCovered) ? `${ef.monthsCovered.toFixed(1)} mo` : "—"}
              meter={ef.target ? ef.liquid / ef.target : 0}
              sub={`Target ${ef.targetMonths} months · ${money(ef.target)}`}
            />
            <Stat
              label="Retirement odds"
              value={profile.retirement.desiredAnnualSpend > 0 ? percent(rp.sim.successProbability) : "—"}
              meter={profile.retirement.desiredAnnualSpend > 0 ? rp.sim.successProbability : 0}
              sub={`money lasts to ${profile.retirement.planToAge} in simulated markets`}
            />
            <Stat
              label="Debt-free in"
              value={totalDebt > 0 ? months(advice.debt.avalanche.months) : "Debt-free"}
              sub={totalDebt > 0 ? "Avalanche, using your full surplus" : "Nice work"}
            />
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Your next steps</h2>
              <span className="muted">In priority order · amounts are what your {money(Math.max(0, cf.surplus))}/mo surplus covers</span>
            </div>
            <ol className="recs">
              {advice.recommendations.map((r) => (
                <li key={r.id} className={`rec rec-${r.priority}`}>
                  <span className={`badge ${r.priority}`}>
                    <Icon name={PRIORITY[r.priority].icon} size={14} /> {PRIORITY[r.priority].label}
                  </span>
                  <div className="rec-body">
                    <h3>{r.title}</h3>
                    <p>{r.detail}</p>
                    <p className="rec-action">
                      <Icon name="check" size={14} /> {r.action}
                    </p>
                  </div>
                  {(r.monthly ?? 0) > 0.5 || r.needed ? (
                    <span className="rec-amount">
                      {(r.monthly ?? 0) > 0.5 ? `${money(r.monthly!)}/mo` : "$0/mo"}
                      {r.needed && <small>of {money(r.needed)} needed</small>}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Where your take-home pay goes</h2>
              <span className="muted">{money(cf.income)}/mo</span>
            </div>
            <AllocationBar
              total={cf.income}
              format={(n) => money(n)}
              segments={[
                { key: "needs", label: "Needs", value: cf.needs, color: "var(--series-1)" },
                { key: "debt", label: "Debt minimums", value: cf.debtMinimums, color: "var(--series-2)" },
                { key: "wants", label: "Wants", value: cf.wants, color: "var(--series-3)" },
                { key: "surplus", label: "Unallocated surplus", value: Math.max(0, cf.surplus), color: "var(--series-4)" },
              ]}
            />
            <p className="muted small">
              Guideline: about 50% needs, 30% wants, 20% saving and extra debt payments. You're at {percent(cf.needsShare)} /{" "}
              {percent(cf.wantsShare)} / {percent(Math.max(0, cf.surplusShare))}.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, meter, negative }: { label: string; value: string; sub: string; meter?: number; negative?: boolean }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${negative ? "neg" : ""}`}>{value}</span>
      {meter !== undefined && <Meter value={meter} label={label} />}
      <span className="stat-sub">{sub}</span>
    </div>
  );
}

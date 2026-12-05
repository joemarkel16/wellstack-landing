import { useMemo, useState } from "react";
import { LineChart } from "../components/charts";
import { NumberField } from "../components/fields";
import { planDebtPayoff } from "../engine/advisor";
import { money, months } from "../format";
import { useVault } from "../state/session";

export function DebtPlanner({ defaultExtra }: { defaultExtra: number }) {
  const { profile } = useVault();
  const [extra, setExtra] = useState(Math.max(0, Math.round(defaultExtra)));
  const debts = useMemo(() => profile.debts.filter((d) => d.balance > 0), [profile.debts]);
  const av = useMemo(() => planDebtPayoff(debts, extra, "avalanche"), [debts, extra]);
  const sb = useMemo(() => planDebtPayoff(debts, extra, "snowball"), [debts, extra]);
  const minOnly = useMemo(() => planDebtPayoff(debts, 0, "avalanche"), [debts]);

  if (!debts.length) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <p className="eyebrow">Debt payoff</p>
            <h1>No debts on file</h1>
            <p className="muted">Add debts in your profile to compare payoff strategies.</p>
          </div>
        </header>
      </div>
    );
  }

  const len = Math.min(Math.max(av.balances.length, sb.balances.length, Number.isFinite(minOnly.months) ? minOnly.balances.length : 0), 241);
  const pad = (xs: number[]) => Array.from({ length: len }, (_, i) => xs[i] ?? 0);
  const saved = sb.totalInterest - av.totalInterest;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Debt payoff</p>
          <h1>Avalanche vs. snowball</h1>
          <p className="muted">
            Both pay every minimum, then send the extra to one target. <b>Avalanche</b> targets the highest rate (least interest).{" "}
            <b>Snowball</b> targets the smallest balance (quicker early wins).
          </p>
        </div>
      </header>

      <section className="card">
        <div className="form-grid narrow">
          <NumberField label="Extra payment each month" prefix="$" value={extra} onChange={setExtra} hint={`Your current surplus is ${money(defaultExtra)}/mo.`} />
        </div>
        <div className="compare">
          {[av, sb].map((p) => (
            <div key={p.strategy} className={`compare-col ${p.strategy === "avalanche" && saved > 0.5 ? "best" : ""}`}>
              <h3>{p.strategy === "avalanche" ? "Avalanche" : "Snowball"}</h3>
              <dl>
                <div>
                  <dt>Debt-free in</dt>
                  <dd>{months(p.months)}</dd>
                </div>
                <div>
                  <dt>Total interest</dt>
                  <dd>{money(p.totalInterest)}</dd>
                </div>
              </dl>
              <ol className="payoff-order">
                {p.payoffOrder.map((o) => (
                  <li key={o.id}>
                    {o.name || "Unnamed debt"} <span className="muted">· month {o.month}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          <div className="compare-col">
            <h3>Minimums only</h3>
            <dl>
              <div>
                <dt>Debt-free in</dt>
                <dd>{months(minOnly.months)}</dd>
              </div>
              <div>
                <dt>Total interest</dt>
                <dd>{minOnly.neverPaysOff ? "Never pays off" : money(minOnly.totalInterest)}</dd>
              </div>
            </dl>
          </div>
        </div>
        {av.payoffOrder.map((o) => o.id).join() === sb.payoffOrder.map((o) => o.id).join() && (
          <p className="notice info">
            For your debts both methods pick the same order — your highest-rate debt is also your smallest — so the results are identical.
          </p>
        )}
        {saved > 0.5 && (
          <p className="notice good">
            Avalanche saves {money(saved)} in interest versus snowball. Prefer snowball only if quick wins will keep you motivated.
          </p>
        )}
        {(av.neverPaysOff || sb.neverPaysOff) && (
          <p className="notice error">At this payment level some debt never pays off — payments don't cover interest. Increase the extra payment.</p>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Total balance over time</h2>
        </div>
        <LineChart
          ariaLabel="Total remaining debt balance by month for each strategy"
          x={Array.from({ length: len }, (_, i) => i)}
          endLabels={false}
          formatX={(m) => (m === 0 ? "Now" : `Mo ${m}`)}
          formatY={(v) => money(v, { compact: true })}
          formatValue={(v) => money(v)}
          series={[
            { key: "av", label: "Avalanche", color: "var(--series-1)", values: pad(av.balances) },
            { key: "sb", label: "Snowball", color: "var(--series-2)", values: pad(sb.balances) },
            ...(Number.isFinite(minOnly.months) ? [{ key: "min", label: "Minimums", color: "var(--series-3)", values: pad(minOnly.balances), dashed: true }] : []),
          ]}
        />
      </section>
    </div>
  );
}

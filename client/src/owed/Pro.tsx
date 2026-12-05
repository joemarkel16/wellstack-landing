import { proSignals, VETTING } from "../engine/pro";
import type { Model } from "./model";
import { Back } from "./ui";
import type { Go } from "./OwedApp";

/**
 * When a person is worth more than an app, from the user's own numbers. Names kinds of
 * professional and how to check one; never a firm, and nothing here counts as Money Found.
 */
export function Pro({ m, go }: { m: Model; go: Go }) {
  const signals = proSignals(m.profile);
  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "you" })} label="You" />
      </header>
      <h1 className="ow-h1">When to get a pro</h1>
      <p className="muted">
        Owed finds money in your own numbers and explains how the rules work. Some situations need a person who can look at everything, act for you, or take
        responsibility for advice. {signals.length ? "Based on your numbers:" : "Nothing in your numbers calls for one right now."}
      </p>

      {signals.map((s) => (
        <section key={s.id} className={`ow-pro ${s.level}`} aria-labelledby={`pro-${s.id}`}>
          {s.level === "now" && <span className="ow-badge warn">Worth doing soon</span>}
          <h2 id={`pro-${s.id}`} className="ow-pro-title">{s.title}</h2>
          <p>{s.why}</p>
          <dl>
            <dt>Who</dt>
            <dd>{s.who}</dd>
            <dt>Cost</dt>
            <dd>{s.cost}</dd>
          </dl>
          <ul>{s.how.map((h) => <li key={h}>{h}</li>)}</ul>
        </section>
      ))}

      <section>
        <div className="ow-section-title"><span>You don't need to pay anyone to</span></div>
        <ul className="ow-mini-steps" style={{ fontSize: 15 }}>
          <li>raise your 401(k) contribution to get the full match</li>
          <li>open an HSA, cancel a subscription or switch to a savings account that pays more</li>
          <li>search for unclaimed money (official state searches are free)</li>
          <li>enroll in a federal student loan repayment plan</li>
        </ul>
      </section>

      {!signals.some((s) => s.kind === "planner") && (
        <details className="ow-disclose">
          <summary><span>If you do look for an advisor or planner</span></summary>
          <ul>{VETTING.map((v) => <li key={v}>{v}</li>)}</ul>
        </details>
      )}

      <p className="ow-info">General information, not a referral. Owed isn't paid by anyone it mentions and doesn't recommend specific firms.</p>
    </>
  );
}

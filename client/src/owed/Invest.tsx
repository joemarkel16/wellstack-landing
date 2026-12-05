import { CATEGORIES, FUND_DATA_NOTE, LOW_FEE_PCT, STAGE_LABEL, fundsByCategory, ownFees, stageOf, targetDateYear } from "../engine/invest";
import type { Model } from "./model";
import { Back } from "./ui";
import type { Go } from "./OwedApp";

const usd = (v: number) => "$" + Math.round(v).toLocaleString("en-US");
const pct = (v: number) => `${+v.toFixed(4)}%`;

/** Investing, as a preview for investor demos only. See engine/invest.ts for what it may not do. */
export function Invest({ m, go }: { m: Model; go: Go }) {
  const p = m.profile;
  const fees = ownFees(p);
  const td = targetDateYear(p, new Date());
  const stage = STAGE_LABEL[stageOf(p.about.age)];
  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "you" })} label="You" />
        <span className="ow-badge warn">Preview</span>
      </header>
      <h1 className="ow-h1">Investing</h1>
      <p className="ow-info" role="note">
        Preview for demos. Not shown to real users until a lawyer has reviewed it: ordering funds by age can count as a personal recommendation.
      </p>

      <section aria-labelledby="inv-own">
        <div className="ow-section-title"><span id="inv-own">What your funds cost</span></div>
        {fees.accounts.length ? (
          <>
            {fees.accounts.map((a) => (
              <div key={a.account.id} className="ow-inv-row">
                <span className="l"><span>{a.account.name}</span><small>{usd(a.balance)} at {pct(a.expenseRatioPct)} a year</small></span>
                <span className="r">{usd(a.yearlyCost)}<small>a year</small></span>
              </div>
            ))}
            <p className="muted">
              You pay about {usd(fees.total)} a year in fund fees.
              {fees.accounts.some((a) => a.expenseRatioPct > LOW_FEE_PCT) &&
                ` Broad index funds often charge under ${LOW_FEE_PCT}%. Your plan's fund list shows each fund's fee.`}
            </p>
          </>
        ) : (
          <p className="muted">Add what your investment accounts hold under Your numbers to see what their funds cost.</p>
        )}
      </section>

      <section aria-labelledby="inv-td">
        <div className="ow-section-title"><span id="inv-td">Funds named for your retirement year</span></div>
        <p>
          If you retire at {p.about.retirementAge}, that's around {td.retireYear}. Target-date funds are named in five-year steps, so the one closest is a{" "}
          <b>{td.year}</b> fund. It holds mostly stocks now and shifts toward bonds as {td.year} gets closer. Many 401(k) plans offer one; check your plan's
          fund list.
        </p>
      </section>

      <section aria-labelledby="inv-list">
        <div className="ow-section-title"><span id="inv-list">Widely held ETFs</span><span>Ordered for {stage}</span></div>
        {fundsByCategory(p.about.age).map(({ category, funds }) => (
          <div key={category} className="ow-inv-cat">
            <h2 className="ow-inv-h">{CATEGORIES[category].title}</h2>
            <p className="muted">{CATEGORIES[category].what}</p>
            <ul>
              {funds.map((f) => (
                <li key={f.ticker}>
                  <b>{f.ticker}</b> <span className="muted">{f.name}</span> <span className="ow-inv-fee">{pct(f.expenseRatioPct)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="ow-info">{FUND_DATA_NOTE}</p>
      </section>

      <p className="ow-info">General information, not a recommendation to buy or sell. Owed isn't paid by any fund or broker it shows.</p>
    </>
  );
}

import { useState, type FormEvent } from "react";
import { recurringTotals } from "../engine/spending";
import { uid, type Recurring } from "../engine/types";
import { fmt, type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

const day = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const cents = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Every recurring charge in one place: found in linked transactions or typed in. Nothing here
 * counts as Money Found until the user cancels something (F6); a cancelled charge that comes
 * back is flagged and stops counting.
 */
export function Subscriptions({ m, go, toast }: { m: Model; go: Go; toast: (t: string) => void }) {
  const { profile, update, today } = m;
  const t = recurringTotals(profile);
  const active = profile.recurring.filter((r) => r.status === "active").sort((a, b) => b.monthly - a.monthly);
  const cancelled = profile.recurring.filter((r) => r.status === "cancelled" && !r.stillChargingSince);
  const sharing = profile.fees.length > 0 || profile.recurring.some((r) => r.source);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const n = Number(amount.replace(/[$,\s]/g, ""));

  const patch = (id: string, fn: (r: Recurring) => Recurring) => update((p) => ({ ...p, recurring: p.recurring.map((r) => (r.id === id ? fn(r) : r)) }));
  const cancel = (r: Recurring) => {
    patch(r.id, (x) => ({ ...x, status: "cancelled", cancelledAt: today, keptAt: undefined }));
    toast(`Cancelled. ${fmt(r.monthly * 12)} a year counts as found${r.source ? "; we'll watch for any later charge" : ""}.`);
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !(n > 0 && n < 1e5)) return;
    update((p) => ({ ...p, recurring: [...p.recurring, { id: uid(), name: name.trim(), monthly: n, status: "active" }] }));
    setName("");
    setAmount("");
  };

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "home" })} label="Found" />
      </header>
      <h1 className="ow-h1">Recurring charges</h1>
      <section className="ow-in" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="ow-hero tab" style={{ fontSize: 56 }}>{fmt(t.monthly)}</span>
        <span className="muted">
          a month on {t.count} recurring {t.count === 1 ? "charge" : "charges"}, {fmt(t.yearly)} a year. Only what you cancel counts as found.
        </span>
      </section>

      {t.stillCharging.length > 0 && (
        <section>
          <div className="ow-section-title"><span>Still charging after you cancelled</span></div>
          {t.stillCharging.map((r) => (
            <button key={r.id} className="ow-row" onClick={() => go({ name: "move", key: `F6:${r.id}` })}>
              <span className="l">
                <span>{r.name}</span>
                <small>Cancelled {day(r.cancelledAt!)} · charged again {day(r.stillChargingSince!)}</small>
              </span>
              <span className="r"><span className="ow-badge warn">Get it back</span></span>
            </button>
          ))}
        </section>
      )}

      <section>
        <div className="ow-section-title"><span>Active</span></div>
        {active.length === 0 && (
          <p className="muted" style={{ padding: "8px 0" }}>
            {sharing ? "Nothing recurring in your shared transactions." : "None yet. Turn on transactions for a bank or card under All accounts and we'll find them, or add one below."}
          </p>
        )}
        {active.map((r) => (
          <div key={r.id} className="ow-sub">
            <div className="ow-sub-top">
              <span className="l">
                <span>{r.name}</span>
                <small>
                  {r.cadence === "weekly" ? "Weekly" : "Monthly"}
                  {r.lastSeen ? ` · last charged ${day(r.lastSeen)}` : " · typed in"}
                  {r.keptAt ? " · kept" : ""}
                </small>
                {r.previousMonthly !== undefined && r.previousMonthly < r.monthly && (
                  <small className="ow-up">Went up from {cents(r.previousMonthly)} to {cents(r.monthly)}{r.priceRoseAt ? ` on ${day(r.priceRoseAt)}` : ""}</small>
                )}
              </span>
              <span className="r tab">{cents(r.monthly)}<small className="muted"> /mo</small></span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="ow-btn sm" onClick={() => cancel(r)} aria-label={`I cancelled ${r.name}`}>I cancelled it</button>
              {!r.keptAt && (
                <button className="ow-btn ghost sm" onClick={() => patch(r.id, (x) => ({ ...x, keptAt: today }))} aria-label={`Keep ${r.name}`}>Keep</button>
              )}
            </div>
          </div>
        ))}
      </section>

      {cancelled.length > 0 && (
        <section>
          <div className="ow-section-title"><span>Cancelled</span></div>
          {cancelled.map((r) => (
            <div key={r.id} className="ow-row">
              <span className="check"><span style={{ color: "var(--accent)" }}><Ico name="check" stroke={2.2} /></span>{r.name}</span>
              <span className="r soft tab">{r.cancelledAt ? day(r.cancelledAt) : ""}</span>
            </div>
          ))}
        </section>
      )}

      <form className="ow-answer" onSubmit={add}>
        <span>Add one by hand</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="ow-input" style={{ height: 44, fontSize: 16 }} aria-label="Name" placeholder="Name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <input className="ow-input" style={{ height: 44, fontSize: 16, width: 110 }} inputMode="decimal" aria-label="Monthly cost, $" placeholder="$ /mo" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <button className="ow-btn sm" type="submit" disabled={!name.trim() || !(n > 0)}>Add</button>
        </div>
      </form>

      <p className="ow-info">
        Found on this device in transactions you chose to share. We keep only the merchant, the cost and the last charge date, encrypted in your vault; the transactions
        themselves are discarded.
      </p>
      <button className="ow-btn ghost block" onClick={() => go({ name: "accounts" })}>Choose what to share</button>
    </>
  );
}

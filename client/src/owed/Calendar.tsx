import { moneyCalendar, toIcs, type MoneyDate } from "../engine/calendar";
import { type Model } from "./model";
import { Back, Ico } from "./ui";
import type { Go } from "./OwedApp";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayLabel = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const monthLabel = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** Built on the device and handed to the user's own calendar app; nothing goes to a server. */
function download(events: MoneyDate[], name: string) {
  const url = URL.createObjectURL(new Blob([toIcs(events, new Date().toISOString())], { type: "text/calendar" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

export function upcoming(m: Model, days = 45): MoneyDate[] {
  const end = new Date(Date.parse(m.today + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
  return moneyCalendar(m.profile, m.mf, m.today).filter((e) => e.date <= end);
}

export function Calendar({ m, go, toast }: { m: Model; go: Go; toast: (t: string) => void }) {
  const events = moneyCalendar(m.profile, m.mf, m.today);
  const months = [...new Set(events.map((e) => e.date.slice(0, 7)))];
  const oe = m.profile.benefits.openEnrollmentMonth;

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "home" })} label="Found" />
        {events.length > 0 && (
          <button className="ow-btn ghost sm" onClick={() => { download(events, "owed-money-calendar.ics"); toast("Calendar file saved. Open it to add the dates."); }}>
            <Ico name="download" size={16} /> Add all
          </button>
        )}
      </header>
      <h1 className="ow-h1">Money calendar</h1>
      <p className="muted">The dates that matter for your own moves over the next year. It changes as you act.</p>

      {months.map((mo) => (
        <section key={mo}>
          <div className="ow-section-title"><span>{monthLabel(mo + "-01")}</span></div>
          {events.filter((e) => e.date.startsWith(mo)).map((e) => (
            <div key={e.id} className="ow-sub">
              <div className="ow-sub-top">
                <span className="l">
                  <small>{dayLabel(e.date)}</small>
                  <span style={{ fontWeight: 500 }}>{e.title}</span>
                  <small>{e.detail}</small>
                </span>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {e.target && (
                  <button className="ow-btn sm" onClick={() => go(e.target!)} aria-label={`Open: ${e.title}`}>Open</button>
                )}
                <button className="ow-btn ghost sm" onClick={() => download([e], `owed-${e.id}.ics`)} aria-label={`Add to calendar: ${e.title}`}>
                  Add to calendar
                </button>
              </div>
            </div>
          ))}
        </section>
      ))}

      <section className="ow-answer">
        <label htmlFor="oe-month">When does your employer's open enrollment start?</label>
        <select
          id="oe-month"
          className="ow-input"
          style={{ height: 44, fontSize: 16 }}
          value={oe ?? ""}
          onChange={(ev) => m.update((p) => ({ ...p, benefits: { ...p.benefits, openEnrollmentMonth: ev.target.value ? Number(ev.target.value) : undefined } }))}
        >
          <option value="">Not sure</option>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <small className="muted">Many employers hold it in November. It's the one window each year to change most benefits.</small>
      </section>

      <p className="ow-info">
        Calendar files are made on this device and go straight to your calendar app. They carry the title and note shown here, so anyone who can see your calendar can see them.
      </p>
    </>
  );
}

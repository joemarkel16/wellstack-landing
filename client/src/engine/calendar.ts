import { RESEARCH_AFTER_DAYS, STATES } from "./forgotten";
import type { MoneyFound } from "./moneyFound";
import { daysBetween, FILING_DEADLINE_2026 } from "./reference";
import type { Profile } from "./types";

/**
 * The money calendar: dates that matter for the user's own moves over the next year. Derived
 * from the profile and Money Found, so it changes as they act; nothing here is stored. Pure.
 * Every date is either fixed by law or a published rule (W-2s by January 31, the filing
 * deadline) or comes from the user's own data (a renewal, a search a year old).
 */

export interface MoneyDate {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  detail: string;
  kind: "tax" | "benefits" | "renewal" | "search";
  /** Where tapping it should go. */
  target?: { name: "move"; key: string } | { name: "forgotten" } | { name: "subscriptions" } | { name: "jobchange" };
}

const HORIZON_DAYS = 365;
const RENEWAL_HORIZON_DAYS = 31;
const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const cents = (n: number) => "$" + n.toFixed(2);

const addDays = (iso: string, d: number) => {
  const t = new Date(iso.slice(0, 10) + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

/** Next date (today or later) falling on month/day. */
function nextOn(today: string, month: number, day: number): string {
  const y = Number(today.slice(0, 4));
  const pad = (n: number) => String(n).padStart(2, "0");
  const thisYear = `${y}-${pad(month)}-${pad(day)}`;
  return thisYear >= today ? thisYear : `${y + 1}-${pad(month)}-${pad(day)}`;
}

/** The same day next month, clamped to the month's end (a charge on Jan 31 renews Feb 28). */
function nextMonthly(lastSeen: string): string {
  const [y, m, d] = lastSeen.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export function moneyCalendar(p: Profile, mf: MoneyFound, today: string): MoneyDate[] {
  const out: MoneyDate[] = [];
  const open = (code: string) => mf.open.filter((o) => o.code === code);
  const working = p.income.grossAnnual > 0 || p.income.monthlyNet > 0;
  const deadline = FILING_DEADLINE_2026.value;
  const taxYear = Number(deadline.slice(0, 4)) - 1;

  if (working) {
    const forms = p.benefits.educationPaid ? "Your W-2 and the school's 1098-T" : "Your W-2";
    out.push({
      id: "forms",
      date: nextOn(today, 1, 31),
      title: `${forms} should arrive`,
      detail: "Employers must send W-2s by January 31. Hold off filing until every form is in, so the return matches what the IRS receives.",
      kind: "tax",
    });
    out.push({
      id: "withholding",
      date: nextOn(today, 1, 10),
      title: "Check your withholding",
      detail: "The IRS suggests checking each January with its Tax Withholding Estimator: a big refund is your own money returned late.",
      kind: "tax",
    });
  }

  if (today <= deadline) {
    const tax = [...open("F12"), ...open("F13"), ...open("F4")];
    const eitc = open("F12").length > 0;
    out.push({
      id: "filing",
      date: deadline,
      title: `Tax returns for ${taxYear} are due`,
      detail: [
        tax.length ? `Claim on this return: ${tax.map((o) => `${o.title.replace(/^Claim (the )?/, "")} (${dollars(o.amount)})`).join(", ")}.` : "",
        eitc ? "Refunds that include the EITC can't be issued before mid-February, so filing on day one won't speed those up." : "",
        "If you'll owe and can't file by then, an extension gives time to file, not to pay.",
      ]
        .filter(Boolean)
        .join(" "),
      kind: "tax",
      ...(tax[0] ? { target: { name: "move" as const, key: tax[0].key } } : {}),
    });
    const saver = open("F4").length > 0;
    const ira = saver || p.retirement.otherMonthly > 0;
    // Only an HSA the user actually has; an unopened one is the HSA move's business.
    const hsa = p.benefits.hsaEligible && p.benefits.hsaOpened;
    if (ira || hsa)
      out.push({
        id: "contribution-deadline",
        date: deadline,
        title: `Last day for ${taxYear} ${ira && hsa ? "IRA and HSA" : ira ? "IRA" : "HSA"} contributions`,
        detail: `Contributions made by the filing deadline can count for ${taxYear}${saver ? ", including toward the Saver's Credit" : ""}. Tell the provider which year a contribution is for.`,
        kind: "tax",
      });
  }

  // Not while the match move is held (the month doesn't balance): a reminder would undo the hold.
  const f1 = open("F1").find((o) => !o.held);
  if (f1)
    out.push({
      id: "match-new-year",
      date: nextOn(today, 1, 2),
      title: "Set your 401(k) contribution for the new year",
      detail: `A new year resets the match. Setting the rate before the first paycheck captures all of it: ${dollars(f1.amount)} a year at your current pay.`,
      kind: "benefits",
      target: { name: "move", key: f1.key },
    });

  const oe = p.benefits.openEnrollmentMonth;
  if (oe && oe >= 1 && oe <= 12) {
    const checks = [
      p.benefits.hsaEligible && !p.benefits.hsaOpened ? "open the HSA to get the employer deposit" : "",
      p.debts.some((d) => d.kind === "student") ? "ask about a student-loan match" : "",
      "check the 401(k) match formula hasn't changed",
    ].filter(Boolean);
    out.push({
      id: "open-enrollment",
      date: nextOn(today, oe, 1),
      title: "Open enrollment",
      detail: `The one window each year to change most benefits. While it's open: ${checks.join("; ")}.`,
      kind: "benefits",
    });
  }

  const jc = p.jobChange;
  if (jc) {
    const { lastDay, fsaBalance, employer } = jc.leaving;
    if (lastDay)
      out.push({
        id: "job-last-day",
        date: lastDay,
        title: `Last day${employer ? ` at ${employer}` : ""}`,
        detail: [
          fsaBalance ? `Spend the ${dollars(fsaBalance)} left in your health FSA before today.` : "",
          "Save your last pay stub and benefits statements.",
        ].filter(Boolean).join(" "),
        kind: "benefits",
        target: { name: "jobchange" },
      });
    const { startDate, employer: neu } = jc.joining;
    if (startDate && !jc.appliedAt)
      out.push({
        id: "job-start",
        date: startDate,
        title: `Start${neu ? ` at ${neu}` : "ing the new job"}`,
        detail: "Enroll in the 401(k) at a rate that gets the full match, and fill in a new W-4.",
        kind: "benefits",
        target: { name: "jobchange" },
      });
  }

  for (const s of p.forgotten.places) {
    if (!s.searchedAt) continue;
    out.push({
      id: `search-${s.code}`,
      date: addDays(s.searchedAt, RESEARCH_AFTER_DAYS + 1),
      title: `Search ${STATES[s.code] ?? s.code} again`,
      detail: "Businesses report unclaimed property to the state every year, so a search from a year ago can miss new money. Free, a few minutes.",
      kind: "search",
      target: { name: "forgotten" },
    });
  }

  for (const r of p.recurring) {
    if (r.status !== "active" || r.cadence !== "monthly" || !r.lastSeen) continue;
    let next = nextMonthly(r.lastSeen);
    while (next < today) next = nextMonthly(next);
    if (daysBetween(today, next) > RENEWAL_HORIZON_DAYS) continue;
    out.push({
      id: `renewal-${r.id}`,
      date: next,
      title: `${r.name} renews`,
      detail: `About ${cents(r.monthly)}, if it charges on the same day as last month. To stop it, cancel before then.`,
      kind: "renewal",
      target: { name: "subscriptions" },
    });
  }

  return out
    .filter((e) => e.date >= today && daysBetween(today, e.date) <= HORIZON_DAYS)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

// ---------- iCalendar export (RFC 5545), built on the device ----------

// Names can come from a bank's data (merchant names), so any line break, including a lone CR,
// becomes an escaped "\n" and other control characters are dropped: no injected properties.
const escapeText = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, "\\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "");

/** Fold lines longer than 75 octets (RFC 5545 §3.1). */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/** All-day events with no reminders added: the user's calendar decides. Nothing leaves the device. */
export function toIcs(events: MoneyDate[], stamp: string): string {
  const d = (iso: string) => iso.slice(0, 10).replace(/-/g, "");
  const ts = stamp.replace(/[-:]/g, "").replace(/\.\d+/, "").slice(0, 15) + "Z";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Owed//Money calendar//EN", "CALSCALE:GREGORIAN"];
  for (const e of events)
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.id}-${d(e.date)}@owed.app`,
      `DTSTAMP:${ts}`,
      `DTSTART;VALUE=DATE:${d(e.date)}`,
      `DTEND;VALUE=DATE:${d(addDays(e.date, 1))}`,
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.detail)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * Reads a pay stub's text (from a PDF's text layer, or pasted) into the few numbers Owed needs.
 * Runs on the device: the document and its text never leave it. Every value keeps the line it
 * came from, so the user can check it before anything is saved.
 *
 * Pay stubs differ by payroll provider, so this looks for labels, not positions. When a label
 * line has several amounts, the first is this period and the last is year to date.
 */
import { confirmedByData, moneyFound } from "./moneyFound";
import type { Profile } from "./types";

export type Frequency = "weekly" | "biweekly" | "semimonthly" | "monthly";
export const PERIODS: Record<Frequency, number> = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };

export interface Found<T> {
  value: T;
  /** The line it was read from, as shown to the user. Empty when worked out from other values. */
  line: string;
  /** "read": taken straight from a labelled line. "worked out": computed, so check it. */
  how: "read" | "worked out";
}

export interface PayStub {
  frequency?: Found<Frequency>;
  grossPeriod?: Found<number>;
  grossYtd?: Found<number>;
  netPeriod?: Found<number>;
  /** The employee's own retirement-plan deferral this period (pre-tax and Roth together). */
  retirementPeriod?: Found<number>;
  /** Percent of pay, when the stub states it. */
  retirementPct?: Found<number>;
  /** Employer's retirement contribution this period, when the stub lists it. */
  employerRetirementPeriod?: Found<number>;
  hsaPeriod?: Found<number>;
  employerHsaPeriod?: Found<number>;
  fsaPeriod?: Found<number>;
  periodEnd?: Found<string>;
  /** Things the reader noticed that the user should know (e.g. overtime makes this period unusual). */
  notes: string[];
}

const MONEY = /\(?-?\$?\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})|\(?-?\$?\s?\d+\.\d{2}\)?/g;
const amounts = (line: string): number[] =>
  (line.match(MONEY) ?? []).map((t) => Math.abs(Number(t.replace(/[$,()\s]/g, "")))).filter((n) => Number.isFinite(n));

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

const EMPLOYER = /\b(employer|er\b|company|match|co\.? contrib|safe harbor)/i;
const RETIREMENT = /\b(401\s*\(?k\)?|403\s*\(?b\)?|457\s*\(?b\)?|tsp\b|retirement|roth\s*401|savings plan)/i;
const HSA = /\bhsa\b|health savings/i;
const FSA = /\b(fsa\b|flexible spending|health care fsa|medical fsa|dependent care)/i;
const LOAN = /\bloan\b/i;

/** Pick the line whose label matches, preferring lines that carry an amount. */
function lines(text: string): string[] {
  return text.split(/\r?\n/).map(norm).filter(Boolean);
}

function pick(ls: string[], test: (l: string) => boolean): string | undefined {
  return ls.find((l) => test(l) && amounts(l).length > 0);
}

function current(line: string): number {
  const a = amounts(line);
  // "Rate Hours Current YTD" rows: with 4 numbers, current is the third. With 2+ numbers, the
  // first is this period unless a later one is smaller (then a rate came first), so take the
  // second-to-last when there are 3 or more.
  if (a.length >= 3) return a[a.length - 2];
  return a[0];
}
const ytd = (line: string): number | undefined => {
  const a = amounts(line);
  return a.length >= 2 ? a[a.length - 1] : undefined;
};

function frequencyFromText(ls: string[]): Found<Frequency> | undefined {
  for (const l of ls) {
    const m = /\b(bi-?weekly|every (?:two|2) weeks|semi-?monthly|twice a month|weekly|monthly)\b/i.exec(l);
    if (!m || !/(pay\s*(frequency|period|cycle|schedule)|frequency|paid)/i.test(l)) continue;
    const w = m[1].toLowerCase().replace("-", "");
    const f: Frequency = w.startsWith("biweekly") || w.includes("two") || w.includes("2") ? "biweekly" : w.startsWith("semi") || w.startsWith("twice") ? "semimonthly" : w === "weekly" ? "weekly" : "monthly";
    return { value: f, line: l, how: "read" };
  }
  return undefined;
}

const DATE = /(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})|(\d{4})-(\d{2})-(\d{2})/g;
function dates(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(DATE)) {
    if (m[4]) out.push(`${m[4]}-${m[5]}-${m[6]}`);
    else {
      const y = m[3].length === 2 ? "20" + m[3] : m[3];
      out.push(`${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`);
    }
  }
  return out.filter((d) => !Number.isNaN(Date.parse(d)));
}

function periodFromDates(ls: string[]): { freq?: Found<Frequency>; end?: Found<string> } {
  const l = ls.find((x) => /period/i.test(x) && dates(x).length >= 2);
  if (!l) return {};
  const [a, b] = dates(l);
  const days = Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
  const value: Frequency | undefined = days >= 6 && days <= 8 ? "weekly" : days >= 13 && days <= 15 ? "biweekly" : days >= 15 && days <= 16 ? "semimonthly" : days >= 28 && days <= 31 ? "monthly" : undefined;
  return { freq: value && { value, line: l, how: "worked out" }, end: { value: b, line: l, how: "read" } };
}

export function readPayStub(text: string): PayStub {
  const ls = lines(text);
  const out: PayStub = { notes: [] };
  const read = (l: string | undefined, v: number | undefined): Found<number> | undefined => (l !== undefined && v !== undefined && v > 0 ? { value: v, line: l, how: "read" } : undefined);

  const grossLine = pick(ls, (l) => /\b(gross\s*(pay|earnings|wages|amount)?|total\s*(earnings|gross))\b/i.test(l) && !/\b(net|taxable)\b/i.test(l));
  out.grossPeriod = read(grossLine, grossLine ? current(grossLine) : undefined);
  out.grossYtd = read(grossLine, grossLine ? ytd(grossLine) : undefined);

  const netLine = pick(ls, (l) => /\b(net\s*(pay|check|amount)|take[- ]home|deposit total|total deposit)/i.test(l));
  out.netPeriod = read(netLine, netLine ? current(netLine) : undefined);

  const retire = ls.filter((l) => RETIREMENT.test(l) && !LOAN.test(l) && amounts(l).length > 0);
  const mine = retire.filter((l) => !EMPLOYER.test(l));
  const theirs = retire.filter((l) => EMPLOYER.test(l));
  if (mine.length) {
    // Pre-tax and Roth deferrals can be separate lines: add them.
    const v = mine.reduce((s, l) => s + current(l), 0);
    out.retirementPeriod = { value: Math.round(v * 100) / 100, line: mine.join(" + "), how: mine.length > 1 ? "worked out" : "read" };
    // A stated percent is only the whole deferral when there's one deferral line; with pre-tax
    // and Roth on separate lines, the match counts both, so the rate is worked out instead.
    const pct = mine.length === 1 ? /(\d{1,2}(?:\.\d+)?)\s?%/.exec(mine[0]) : null;
    if (pct) out.retirementPct = { value: Number(pct[1]), line: pct.input, how: "read" };
  }
  if (theirs.length) out.employerRetirementPeriod = read(theirs[0], current(theirs[0]));

  const hsa = ls.filter((l) => HSA.test(l) && amounts(l).length > 0);
  const hsaMine = hsa.find((l) => !EMPLOYER.test(l));
  const hsaTheirs = hsa.find((l) => EMPLOYER.test(l));
  out.hsaPeriod = read(hsaMine, hsaMine ? current(hsaMine) : undefined);
  out.employerHsaPeriod = read(hsaTheirs, hsaTheirs ? current(hsaTheirs) : undefined);
  const fsa = pick(ls, (l) => FSA.test(l) && !EMPLOYER.test(l));
  out.fsaPeriod = read(fsa, fsa ? current(fsa) : undefined);

  const p = periodFromDates(ls);
  out.frequency = frequencyFromText(ls) ?? p.freq;
  out.periodEnd = p.end;

  // Overtime, bonuses or commissions this period make it a poor guide to a normal year.
  if (ls.some((l) => /\b(overtime|bonus|commission|retro)\b/i.test(l) && amounts(l).length > 0))
    out.notes.push("This stub includes overtime, a bonus or commission, so this period may be bigger than usual. Check the yearly pay.");
  if (out.grossPeriod && out.netPeriod && out.netPeriod.value > out.grossPeriod.value) {
    out.notes.push("Net pay read as more than gross pay, so one of them is probably wrong.");
  }
  return out;
}

/** What the stub implies for the profile, each with how it was reached. Undefined = can't tell. */
export interface StubFacts {
  grossAnnual?: Found<number>;
  monthlyNet?: Found<number>;
  contributionPct?: Found<number>;
  employerRetirementAnnual?: Found<number>;
  hsaOpened?: Found<boolean>;
  employerHsaAnnual?: Found<number>;
}

export function stubFacts(s: PayStub): StubFacts {
  const out: StubFacts = {};
  const n = s.frequency ? PERIODS[s.frequency.value] : undefined;
  const per = (f: Found<number> | undefined, what: string): Found<number> | undefined =>
    f && n ? { value: Math.round(f.value * n), line: `${what}: ${fmt(f.value)} × ${n} pay periods`, how: "worked out" } : undefined;
  out.grossAnnual = per(s.grossPeriod, "Gross pay");
  if (s.netPeriod && n) out.monthlyNet = { value: Math.round((s.netPeriod.value * n) / 12), line: `Net pay: ${fmt(s.netPeriod.value)} × ${n} ÷ 12 months`, how: "worked out" };
  if (s.retirementPct) out.contributionPct = s.retirementPct;
  else if (s.retirementPeriod && s.grossPeriod)
    out.contributionPct = {
      value: Math.round((s.retirementPeriod.value / s.grossPeriod.value) * 1000) / 10,
      line: `${fmt(s.retirementPeriod.value)} ÷ ${fmt(s.grossPeriod.value)} gross`,
      how: "worked out",
    };
  out.employerRetirementAnnual = per(s.employerRetirementPeriod, "Employer contribution");
  if (s.hsaPeriod || s.employerHsaPeriod) out.hsaOpened = { value: true, line: (s.hsaPeriod ?? s.employerHsaPeriod)!.line, how: "read" };
  out.employerHsaAnnual = per(s.employerHsaPeriod, "Employer HSA");
  return out;
}

const fmt = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The facts the user accepted, written into the profile. Nothing else changes. */
export function applyStub(p: Profile, f: Pick<StubFacts, "grossAnnual" | "monthlyNet" | "contributionPct" | "hsaOpened" | "employerHsaAnnual">): Profile {
  return {
    ...p,
    income: {
      ...p.income,
      ...(f.grossAnnual ? { grossAnnual: f.grossAnnual.value } : {}),
      ...(f.monthlyNet ? { monthlyNet: f.monthlyNet.value } : {}),
    },
    retirement: { ...p.retirement, ...(f.contributionPct ? { contributionPct: f.contributionPct.value } : {}) },
    benefits: {
      ...p.benefits,
      ...(f.hsaOpened?.value ? { hsaOpened: true, hsaEligible: true } : {}),
      ...(f.employerHsaAnnual ? { employerHsaAnnual: f.employerHsaAnnual.value } : {}),
    },
  };
}

/**
 * Save the accepted facts. A move the stub shows was already done (an HSA already open, the
 * full match already taken) was never Owed's to claim: its "identified" log entry is dropped,
 * so it isn't counted as captured (honesty rule: only money the user acted on counts).
 */
export function saveStub(p: Profile, f: Parameters<typeof applyStub>[1], today: string): Profile {
  const before = moneyFound(p, today).open.map((o) => o.key);
  const next = applyStub(p, f);
  const stillOpen = new Set(moneyFound(next, today).open.map((o) => o.key));
  const already = new Set(before.filter((k) => !stillOpen.has(k) && confirmedByData(k, next)));
  return { ...next, found: next.found.filter((e) => !(already.has(e.key) && e.status === "identified")) };
}

/** Moves that close because the stub shows they were already in place. */
export function alreadyInPlace(p: Profile, f: Parameters<typeof applyStub>[1], today: string): string[] {
  const next = applyStub(p, f);
  const stillOpen = new Set(moneyFound(next, today).open.map((o) => o.key));
  return moneyFound(p, today).open.map((o) => o.key).filter((k) => !stillOpen.has(k) && confirmedByData(k, next));
}

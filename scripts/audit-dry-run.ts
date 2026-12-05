/**
 * Practice run for the concierge audit: invented young-professional profiles through the real
 * Money Found engine. NOT EVIDENCE. Every figure comes from profiles written for this script,
 * so the results only show what the engine finds under these assumptions: which moves carry the
 * total, where it asks too much, and where it finds nothing. The real audit replaces all of it.
 *
 *   npx tsx scripts/audit-dry-run.ts            # prints the report (markdown)
 *   npx tsx scripts/audit-dry-run.ts --json     # per-profile results
 */
import { moneyFound, type OpportunityCode } from "../client/src/engine/moneyFound";
import { proSignals } from "../client/src/engine/pro";
import { emptyProfile, type Debt, type Profile } from "../client/src/engine/types";

const TODAY = "2026-12-05";

interface Persona {
  id: string;
  /** One line: who this stands for. */
  sketch: string;
  build: (p: Profile) => void;
}

let n = 0;
const id = () => `x${++n}`;
const card = (balance: number, apr = 24.99): Debt => ({ id: id(), name: "Card", kind: "card", balance, apr, minPayment: Math.max(35, Math.round(balance * 0.03)) });
const student = (balance: number, apr = 5.5): Debt => ({ id: id(), name: "Student loan", kind: "student", balance, apr, minPayment: Math.round(balance * 0.011) });
const auto = (balance: number): Debt => ({ id: id(), name: "Car loan", kind: "auto", balance, apr: 7.5, minPayment: Math.round(balance * 0.022) });

/** Pay and spending: take-home ~ 72% of gross; rent ~ 30% of take-home; other needs and wants. */
function base(p: Profile, age: number, gross: number, wantsShare = 0.18) {
  const net = Math.round((gross * 0.72) / 12);
  p.about = { ...p.about, age };
  p.income = { monthlyNet: net, grossAnnual: gross };
  p.expenses = [
    { id: id(), name: "Rent", monthly: Math.round(net * 0.3), kind: "need" },
    { id: id(), name: "Groceries and utilities", monthly: Math.round(net * 0.14), kind: "need" },
    { id: id(), name: "Transport", monthly: Math.round(net * 0.06), kind: "need" },
    { id: id(), name: "Eating out and fun", monthly: Math.round(net * wantsShare), kind: "want" },
  ];
  p.settings.onboardedAt = "2026-11-01";
}
const checking = (balance: number, apy = 0.01) => ({ id: id(), name: "Checking", type: "cash" as const, kind: "checking" as const, balance, apy });
const savings = (balance: number, apy: number) => ({ id: id(), name: "Savings", type: "cash" as const, kind: "savings" as const, balance, apy });
const k401 = (balance: number) => ({ id: id(), name: "401(k)", type: "retirement" as const, kind: "401k" as const, balance });
const match = (p: Profile, contributionPct: number, tiers: { rate: number; upToPct: number }[]) => {
  p.retirement = { ...p.retirement, contributionPct, matchTiers: tiers };
};
const answeredTax = (p: Profile, o: Partial<Profile["benefits"]> = {}) => {
  p.benefits = { ...p.benefits, qualifyingChildren: 0, eitcLastYear: "yes", educationPaid: 0, ...o };
};

export const PERSONAS: Persona[] = [
  { id: "S01", sketch: "23, first job, $48k, 2% into a 100%-to-4% match, cash in checking, card balance", build: (p) => {
    base(p, 23, 48000); match(p, 2, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(5200), k401(1800)]; p.debts = [card(2400)]; answeredTax(p);
  } },
  { id: "S02", sketch: "25, $62k, full match taken, savings already paying well, no debt", build: (p) => {
    base(p, 25, 62000); match(p, 6, [{ rate: 1, upToPct: 3 }, { rate: 0.5, upToPct: 5 }]); p.accounts = [checking(1800), savings(9000, 4.0), k401(7400)]; answeredTax(p);
  } },
  { id: "S03", sketch: "24, $55k, not enrolled in the 401(k), student loans, plan matches loan payments", build: (p) => {
    base(p, 24, 55000); match(p, 0, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(3100)]; p.debts = [student(28000)]; p.benefits.studentLoanMatch = "yes"; answeredTax(p);
  } },
  { id: "S04", sketch: "27, $78k, HSA plan but never opened the HSA (employer adds $750)", build: (p) => {
    base(p, 27, 78000); match(p, 5, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(2600), savings(6000, 0.5), k401(18000)];
    p.benefits = { ...p.benefits, hsaEligible: true, hsaOpened: false, employerHsaAnnual: 750 }; answeredTax(p);
  } },
  { id: "S05", sketch: "22, $41k, no children, didn't claim the EITC (control: under 25 without children isn't eligible)", build: (p) => {
    base(p, 22, 41000, 0.1); match(p, 0, []); p.accounts = [checking(900)]; p.debts = [card(1800)];
    answeredTax(p, { eitcLastYear: "no" });
  } },
  { id: "S06", sketch: "26, $44k, single parent of one, 3% into a 50%-to-6% match", build: (p) => {
    base(p, 26, 44000, 0.08); p.about.dependents = 1; match(p, 3, [{ rate: 0.5, upToPct: 6 }]); p.accounts = [checking(1400), k401(3200)];
    p.benefits = { ...p.benefits, filingStatus: "head_of_household" }; answeredTax(p, { qualifyingChildren: 1, eitcLastYear: "no" });
  } },
  { id: "S07", sketch: "28, $70k, paying for a part-time master's ($6k this year), match taken", build: (p) => {
    base(p, 28, 70000); match(p, 6, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(3000), savings(5000, 3.8), k401(22000)];
    answeredTax(p, { educationPaid: 6000, educationFirstFour: false });
  } },
  { id: "S08", sketch: "25, $58k, $9k card debt at 27%, small emergency fund", build: (p) => {
    base(p, 25, 58000); match(p, 4, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(1500), savings(1200, 0.4), k401(5200)]; p.debts = [card(9000, 27.24)]; answeredTax(p);
  } },
  { id: "S09", sketch: "29, $95k, $24k sitting in a 0.4% savings account, match taken", build: (p) => {
    base(p, 29, 95000); match(p, 8, [{ rate: 1, upToPct: 6 }]); p.accounts = [checking(4000), savings(24000, 0.4), k401(41000)]; answeredTax(p);
  } },
  { id: "S10", sketch: "26, $66k, leaving a job: $2,400 of match vests 5 weeks after the last day, $500 FSA", build: (p) => {
    base(p, 26, 66000); match(p, 5, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(2800), savings(4000, 4.0), k401(9800)]; answeredTax(p);
    p.jobChange = { startedAt: TODAY, leaving: { employer: "Old", lastDay: "2026-12-31", unvestedMatch: 2400, vestDate: "2027-02-04", fsaBalance: 500, oldPlanBalance: 9800 }, joining: { employer: "New", matchRate: 1, matchUpToPct: 4, autoEnrollPct: 3 }, done: [] };
  } },
  { id: "S11", sketch: "24, $52k, monthly account fee and an overdraft in the last two months", build: (p) => {
    base(p, 24, 52000); match(p, 3, [{ rate: 1, upToPct: 3 }]); p.accounts = [checking(700), k401(2500)]; answeredTax(p);
    p.fees = [{ linkId: "L", asOf: TODAY + "T08:00:00Z", windowDays: 120, items: [{ kind: "maintenance", count: 4, total: 48, latestAmount: 12, lastDate: "2026-11-28" }, { kind: "overdraft", count: 1, total: 35, latestAmount: 35, lastDate: "2026-10-27" }] }];
  } },
  { id: "S12", sketch: "27, $85k, contributes 2% to a tiered match, also has a car loan", build: (p) => {
    base(p, 27, 85000); match(p, 2, [{ rate: 1, upToPct: 3 }, { rate: 0.5, upToPct: 5 }]); p.accounts = [checking(3600), savings(7000, 3.9), k401(14000)]; p.debts = [auto(16000)]; answeredTax(p);
  } },
  { id: "S13", sketch: "30, $120k, everything in order (control: should find little)", build: (p) => {
    base(p, 30, 120000); match(p, 10, [{ rate: 1, upToPct: 6 }]); p.accounts = [checking(5000), savings(25000, 4.1), k401(90000)];
    p.benefits = { ...p.benefits, hsaEligible: true, hsaOpened: true, employerHsaAnnual: 1000 }; answeredTax(p);
  } },
  { id: "S14", sketch: "23, $34k, saves 3% with no match plus $100 a month to an IRA (Saver's Credit range)", build: (p) => {
    base(p, 23, 34000, 0.1); match(p, 3, []); p.retirement.otherMonthly = 100; p.accounts = [checking(2000), savings(3000, 4.0), k401(2100)]; answeredTax(p);
  } },
  { id: "S15", sketch: "25, $60k, never answered the follow-up questions (realistic drop-off)", build: (p) => {
    base(p, 25, 60000); match(p, 3, [{ rate: 1, upToPct: 6 }]); p.accounts = [checking(8000), k401(6000)]; p.debts = [student(35000), card(3000)];
  } },
  { id: "S16", sketch: "28, $74k, cancelled two subscriptions this month ($27/mo), match taken", build: (p) => {
    base(p, 28, 74000); match(p, 5, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(2500), savings(10000, 4.0), k401(26000)]; answeredTax(p);
    p.recurring = [{ id: id(), name: "Streaming", monthly: 15.99, status: "cancelled", cancelledAt: "2026-11-20" }, { id: id(), name: "App", monthly: 10.99, status: "cancelled", cancelledAt: "2026-11-25" }];
  } },
  { id: "S17", sketch: "26, $50k, spending more than take-home, cards and student loans", build: (p) => {
    base(p, 26, 50000, 0.34); match(p, 2, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(300), k401(3000)]; p.debts = [card(12000, 28.5), student(30000)]; answeredTax(p);
  } },
  { id: "S18", sketch: "27, $68k, married filing jointly, spouse earns $30k, no match", build: (p) => {
    base(p, 27, 68000); match(p, 0, []); p.accounts = [checking(6000, 0), savings(2000, 0.5)];
    p.benefits = { ...p.benefits, filingStatus: "married_joint", agi: 98000 }; answeredTax(p);
  } },
];

export interface DryResult {
  id: string;
  sketch: string;
  yearly: number;
  oneTime: number;
  byCode: Partial<Record<OpportunityCode, number>>;
  questions: number;
  pro: string[];
}

export function runDry(): DryResult[] {
  return PERSONAS.map((x) => {
    const p = emptyProfile();
    x.build(p);
    const mf = moneyFound(p, TODAY);
    const items = [...mf.open, ...mf.captured];
    const byCode: DryResult["byCode"] = {};
    for (const o of items) byCode[o.code] = (byCode[o.code] ?? 0) + o.amount;
    return {
      id: x.id,
      sketch: x.sketch,
      yearly: Math.round(mf.totals.foundYearly),
      oneTime: Math.round(mf.totals.foundOneTime),
      byCode,
      questions: mf.questions.length,
      pro: proSignals(p).map((s) => s.id),
    };
  });
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const usd = (v: number) => "$" + Math.round(v).toLocaleString("en-US");

function report(rs: DryResult[]): string {
  const codes = [...new Set(rs.flatMap((r) => Object.keys(r.byCode)))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))) as OpportunityCode[];
  const totalAll = rs.reduce((s, r) => s + r.yearly + r.oneTime, 0);
  const lines = [
    `Generated by \`scripts/audit-dry-run.ts\` on ${TODAY}. **${rs.length} invented profiles: not evidence.**`,
    "",
    "| Measure | Result |",
    "|---|---|",
    `| Median yearly identified | ${usd(median(rs.map((r) => r.yearly)))} |`,
    `| Median one-time identified | ${usd(median(rs.map((r) => r.oneTime)))} |`,
    `| Profiles at or above $300 a year | ${rs.filter((r) => r.yearly >= 300).length} of ${rs.length} |`,
    `| Profiles with nothing found | ${rs.filter((r) => r.yearly + r.oneTime === 0).length} |`,
    `| Profiles with open questions | ${rs.filter((r) => r.questions > 0).length} (most: ${Math.max(...rs.map((r) => r.questions))}) |`,
    "",
    "**Share of all money identified, by move** (yearly and one-time together):",
    "",
    "| Move | Profiles | Total | Share |",
    "|---|---|---|---|",
    ...codes
      .map((c) => ({ c, n: rs.filter((r) => r.byCode[c]).length, t: rs.reduce((s, r) => s + (r.byCode[c] ?? 0), 0) }))
      .sort((a, b) => b.t - a.t)
      .map(({ c, n, t }) => `| ${c} | ${n} | ${usd(t)} | ${Math.round((t / totalAll) * 100)}% |`),
    "",
    "**Per profile:**",
    "",
    "| Profile | Sketch | Yearly | One-time | Moves | Questions | Pro signal |",
    "|---|---|---|---|---|---|---|",
    ...rs.map((r) => `| ${r.id} | ${r.sketch} | ${usd(r.yearly)} | ${usd(r.oneTime)} | ${Object.entries(r.byCode).map(([c, v]) => `${c} ${usd(v!)}`).join(", ") || "none"} | ${r.questions} | ${r.pro.join(", ") || "none"} |`),
  ];
  return lines.join("\n");
}

if (process.argv[1]?.endsWith("audit-dry-run.ts")) {
  const rs = runDry();
  console.log(process.argv.includes("--json") ? JSON.stringify(rs, null, 2) : report(rs));
}

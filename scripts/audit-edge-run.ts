/**
 * Edge-case practice run: invented profiles at the edges of Owed's target user, through the real
 * Money Found engine. NOT EVIDENCE. Looks for wrong answers, empty screens, clutter and broken
 * numbers (NaN, negatives), not for typical totals. Companion to scripts/audit-dry-run.ts.
 *
 *   npx tsx scripts/audit-edge-run.ts          # markdown report
 *   npx tsx scripts/audit-edge-run.ts --json   # everything the engine returned
 */
import { moneyFound } from "../client/src/engine/moneyFound";
import { proSignals } from "../client/src/engine/pro";
import { jobChangeChecklist } from "../client/src/engine/jobChange";
import { emptyProfile, type Debt, type Profile } from "../client/src/engine/types";

const TODAY = "2026-12-05";
let n = 0;
const id = () => `e${++n}`;
const card = (balance: number, apr = 24.99): Debt => ({ id: id(), name: "Card", kind: "card", balance, apr, minPayment: Math.max(35, Math.round(balance * 0.03)) });
const student = (balance: number, apr = 5.5): Debt => ({ id: id(), name: "Student loan", kind: "student", balance, apr, minPayment: Math.round(balance * 0.011) });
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
const checking = (balance: number, apy: number | undefined = 0.01) => ({ id: id(), name: "Checking", type: "cash" as const, kind: "checking" as const, balance, apy });
const savings = (balance: number, apy: number | undefined) => ({ id: id(), name: "Savings", type: "cash" as const, kind: "savings" as const, balance, apy });
const plan = (kind: "401k" | "403b" | "ira", balance: number) => ({ id: id(), name: kind, type: "retirement" as const, kind, balance });
const match = (p: Profile, c: number, tiers: { rate: number; upToPct: number }[]) => { p.retirement = { ...p.retirement, contributionPct: c, matchTiers: tiers }; };
const tax = (p: Profile, o: Partial<Profile["benefits"]> = {}) => { p.benefits = { ...p.benefits, qualifyingChildren: 0, eitcLastYear: "yes", educationPaid: 0, ...o }; };

interface Edge { id: string; group: string; sketch: string; expect: string; build: (p: Profile) => void }

export const EDGES: Edge[] = [
  // Outside the core profile
  { id: "E01", group: "No employer plan", sketch: "26, gig and freelance work, $45k variable, no workplace plan, no IRA", expect: "Little or nothing; nothing about a match", build: (p) => {
    base(p, 26, 45000); p.about.incomeStability = "variable"; match(p, 0, []); p.accounts = [checking(4000)]; tax(p);
  } },
  { id: "E02", group: "No employer plan", sketch: "29, self-employed, $70k, $300/mo to an IRA, $15k in checking", expect: "Idle cash; Saver's Credit only if income qualifies", build: (p) => {
    base(p, 29, 70000); p.about.incomeStability = "variable"; match(p, 0, []); p.retirement.otherMonthly = 300; p.accounts = [checking(15000, 0), plan("ira", 12000)]; tax(p);
  } },
  { id: "E03", group: "Two jobs", sketch: "25, two jobs: $40k with a 100%-to-4% match (contributing 0) plus $20k part-time with no plan; entered as one $60k salary", expect: "Match should be 4% of $40k = $1,600, not 4% of $60k", build: (p) => {
    base(p, 25, 60000); match(p, 0, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(2500)]; tax(p);
  } },
  { id: "E03b", group: "Two jobs", sketch: "E03 after answering the new question: $40k of the $60k is from the job with the 401(k)", expect: "Match $1,600", build: (p) => {
    base(p, 25, 60000); match(p, 0, [{ rate: 1, upToPct: 4 }]); p.retirement.planPayAnnual = 40000; p.accounts = [checking(2500)]; tax(p);
  } },
  { id: "E04", group: "Other plan types", sketch: "27, teacher, $52k, 403(b) with no match, contributes 5%", expect: "No match move; maybe idle cash", build: (p) => {
    base(p, 27, 52000); match(p, 5, []); p.accounts = [checking(3000), savings(4000, 4.0), plan("403b", 9000)]; tax(p);
  } },
  { id: "E05", group: "Irregular pay", sketch: "24, hourly with swinging hours, $38k average, small buffer, 1% into a 50%-to-6% match", expect: "Match, held only if short", build: (p) => {
    base(p, 24, 38000, 0.12); p.about.incomeStability = "variable"; match(p, 1, [{ rate: 0.5, upToPct: 6 }]); p.accounts = [checking(600)]; tax(p);
  } },
  { id: "E06", group: "Nothing to find", sketch: "28, $40k, no match offered, no debt, savings at 4.2%, credits not applicable", expect: "Nothing; a clear 'you're in good shape' rather than an empty screen", build: (p) => {
    base(p, 28, 40000); match(p, 0, []); p.accounts = [checking(1200), savings(8000, 4.2)]; tax(p);
  } },
  // Bad or extreme inputs
  { id: "E07", group: "Bad input", sketch: "25, between jobs: income $0, $3k checking, card debt", expect: "No crash, no NaN; no match maths", build: (p) => {
    p.about.age = 25; p.income = { monthlyNet: 0, grossAnnual: 0 }; p.expenses = [{ id: id(), name: "Rent", monthly: 1200, kind: "need" }]; p.accounts = [checking(3000)]; p.debts = [card(2000)]; p.settings.onboardedAt = "2026-11-01"; tax(p);
  } },
  { id: "E08", group: "Bad input", sketch: "26, $60k, contribution typed as 50% (meant 5%), 100%-to-5% match", expect: "Nothing found; ideally a sanity question", build: (p) => {
    base(p, 26, 60000); match(p, 50, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(2000)]; tax(p);
  } },
  { id: "E09", group: "Bad input", sketch: "27, $55k, take-home typed as yearly ($39,600 a month)", expect: "Ideally flagged; at least no absurd payoff plan", build: (p) => {
    base(p, 27, 55000); p.income.monthlyNet = 39600; match(p, 5, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(2000)]; p.debts = [card(5000)]; tax(p);
  } },
  { id: "E10", group: "Small amounts", sketch: "26, $50k, contributes 5.9% to a 50%-to-6% match", expect: "A $25 move at most; is it clutter?", build: (p) => {
    base(p, 26, 50000); match(p, 5.9, [{ rate: 0.5, upToPct: 6 }]); p.accounts = [checking(2000), savings(5000, 4.0)]; tax(p);
  } },
  // Debt edges
  { id: "E11", group: "Debt", sketch: "25, $56k, $6k on a 0% promotional card, match taken", expect: "No high-interest move", build: (p) => {
    base(p, 25, 56000); match(p, 4, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(2500)]; p.debts = [card(6000, 0)]; tax(p);
  } },
  { id: "E12", group: "Debt", sketch: "27, $48k, short each month, no match, $14k across two cards", expect: "Debt pro signal (free help); nothing that lowers take-home", build: (p) => {
    base(p, 27, 48000, 0.36); match(p, 0, []); p.accounts = [checking(200)]; p.debts = [card(8000, 29.99), card(6000, 26.5)]; tax(p);
  } },
  // Tax-credit edges
  { id: "E13", group: "Tax credits", sketch: "30, $30k, head of household, three children, didn't claim the EITC", expect: "Large EITC; Saver's Credit capped by low tax", build: (p) => {
    base(p, 30, 30000, 0.05); p.about.dependents = 3; match(p, 2, [{ rate: 1, upToPct: 3 }]); p.accounts = [checking(500), plan("401k", 1500)];
    tax(p, { filingStatus: "head_of_household", qualifyingChildren: 3, eitcLastYear: "no" });
  } },
  { id: "E14", group: "Tax credits", sketch: "19, first job, $28k, still claimed as a dependent, saving 3%", expect: "No Saver's Credit (dependent), no EITC (under 25, no children)", build: (p) => {
    base(p, 19, 28000); match(p, 3, [{ rate: 1, upToPct: 3 }]); p.accounts = [checking(1500)];
    tax(p, { studentOrDependent: true, eitcLastYear: "no" });
  } },
  { id: "E15", group: "Tax credits", sketch: "26, married filing jointly, one child, household $52k, didn't claim the EITC, saving 4%", expect: "EITC for a couple; Saver's Credit at joint limits", build: (p) => {
    base(p, 26, 34000, 0.05); p.about.dependents = 1; match(p, 4, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(1500), plan("401k", 4000)];
    tax(p, { filingStatus: "married_joint", agi: 52000, qualifyingChildren: 1, eitcLastYear: "no" });
  } },
  // Job-change edges
  { id: "E16", group: "Job change", sketch: "27, leaving; match already vested, no FSA; new job has no match", expect: "No F15 money; checklist still useful", build: (p) => {
    base(p, 27, 62000); match(p, 5, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(3000), plan("401k", 15000)]; tax(p);
    p.jobChange = { startedAt: TODAY, leaving: { employer: "Old", lastDay: "2026-12-31", unvestedMatch: 0, fsaBalance: 0, oldPlanBalance: 15000 }, joining: { employer: "New", matchRate: 0, matchUpToPct: 0 }, done: [] };
  } },
  { id: "E17", group: "Job change", sketch: "28, leaving after the match vests (vest date before last day)", expect: "No unvested-match warning", build: (p) => {
    base(p, 28, 70000); match(p, 5, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(3000), plan("401k", 20000)]; tax(p);
    p.jobChange = { startedAt: TODAY, leaving: { employer: "Old", lastDay: "2027-01-31", unvestedMatch: 3000, vestDate: "2027-01-15", fsaBalance: 0, oldPlanBalance: 20000 }, joining: { employer: "New", matchRate: 1, matchUpToPct: 4, autoEnrollPct: 3 }, done: [] };
  } },
  { id: "E18", group: "Job change", sketch: "25, leaving with a last day already past and $1,800 unvested", expect: "Shouldn't tell them to move the date", build: (p) => {
    base(p, 25, 55000); match(p, 4, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(2000), plan("401k", 6000)]; tax(p);
    p.jobChange = { startedAt: "2026-11-01", leaving: { employer: "Old", lastDay: "2026-11-20", unvestedMatch: 1800, vestDate: "2026-12-20", fsaBalance: 300, oldPlanBalance: 6000 }, joining: { employer: "New" }, done: [] };
  } },
  // Data edges
  { id: "E19", group: "Unknowns", sketch: "26, $64k, $20k cash with interest rate unknown, HSA eligible with deposit unknown, loans with match unknown", expect: "Questions, not guesses", build: (p) => {
    base(p, 26, 64000); match(p, 2, [{ rate: 1, upToPct: 4 }]); p.accounts = [checking(4000, undefined), savings(16000, undefined)]; p.debts = [student(25000)];
    p.benefits = { ...p.benefits, hsaEligible: true, hsaOpened: false, employerHsaAnnual: 0 }; tax(p);
  } },
  { id: "E20", group: "Unknowns", sketch: "28, $72k, student-loan match 'yes' but loans paid off, contributing 2% of a 100%-to-5% match", expect: "Plain F1; no loan route", build: (p) => {
    base(p, 28, 72000); match(p, 2, [{ rate: 1, upToPct: 5 }]); p.accounts = [checking(3000)]; p.debts = [student(0)]; p.benefits.studentLoanMatch = "yes"; tax(p);
  } },
];

const usd = (v: number) => "$" + Math.round(v).toLocaleString("en-US");
const bad = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "BAD_NUMBER" : v)).includes("BAD_NUMBER");

export function runEdges() {
  return EDGES.map((e) => {
    const p = emptyProfile();
    e.build(p);
    let mf, pro, checklist;
    try {
      mf = moneyFound(p, TODAY);
      pro = proSignals(p).map((s) => s.id);
      checklist = p.jobChange ? jobChangeChecklist(p).map((c) => c.title ?? c.id) : undefined;
    } catch (err) {
      return { ...e, error: String(err) };
    }
    const items = [...mf.open, ...mf.captured];
    return {
      id: e.id, group: e.group, sketch: e.sketch, expect: e.expect,
      yearly: Math.round(mf.totals.foundYearly), oneTime: Math.round(mf.totals.foundOneTime),
      moves: items.map((o) => ({ code: o.code, title: o.title, amount: o.amount, held: o.held, steps: o.steps, assumptions: o.assumptions })),
      questions: mf.questions.map((q) => q.prompt), info: mf.info.map((i) => i.title), pro,
      checklist, negative: items.some((o) => o.amount < 0), badNumber: bad(mf),
    };
  });
}

if (process.argv[1]?.endsWith("audit-edge-run.ts")) {
  const rs = runEdges();
  if (process.argv.includes("--json")) console.log(JSON.stringify(rs, null, 2));
  else {
    console.log("| Profile | Group | Sketch | Expect | Yearly | One-time | Moves | Questions | Pro |\n|---|---|---|---|---|---|---|---|---|");
    for (const r of rs as any[]) console.log(r.error ? `| ${r.id} | ${r.group} | ${r.sketch} | ${r.expect} | ERROR: ${r.error} |||||` :
      `| ${r.id} | ${r.group} | ${r.sketch} | ${r.expect} | ${usd(r.yearly)} | ${usd(r.oneTime)} | ${r.moves.map((m: any) => `${m.code} ${usd(m.amount)}${m.held ? " (held)" : ""}`).join(", ") || "none"} | ${r.questions.length} | ${r.pro.join(", ") || "none"}${r.badNumber ? " **BAD NUMBER**" : ""}${r.negative ? " **NEGATIVE**" : ""} |`);
  }
}

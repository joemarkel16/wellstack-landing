/**
 * Generates the blinded case set for CFP® review from the live engine.
 *   npx tsx scripts/gen-cfp-cases.ts
 * Writes docs/review/cfp-cases/{PART_A_inputs.md, PART_B_engine_output.md, grading.csv}.
 *
 * The 25 personas are SYNTHETIC and hand-designed to exercise each rule and its
 * edges (they are not drawn from survey microdata). Case IDs are shuffled with a
 * fixed seed so a reviewer can't infer which rule a case targets from its number.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { advise } from "../client/src/engine/advisor";
import { emptyProfile, type Profile } from "../client/src/engine/types";
import { rng } from "../client/src/engine/simulation";

type Spec = {
  note: string; // what the case probes — kept OUT of Part A
  age: number; retire?: number; deps?: number; variable?: boolean;
  net: number; gross: number;
  needs: number; wants: number;
  cash: number; invest?: number; retireBal: number;
  debts?: [string, number, number, number][]; // name, balance, APR, min
  contrib?: number; match?: number; other?: number; stocks?: number;
  spend?: number; guaranteed?: number;
  goals?: [string, number, number, number][]; // name, target, saved, months
};

const specs: Spec[] = [
  { note: "Negative cash flow, wants can close it", age: 29, net: 3200, gross: 52000, needs: 2600, wants: 900, cash: 400, retireBal: 2000, debts: [["Card", 2100, 27.9, 60]], contrib: 0, match: 4, spend: 40000, guaranteed: 18000 },
  { note: "Negative cash flow, wants can't close it", age: 41, deps: 2, net: 3800, gross: 61000, needs: 3900, wants: 150, cash: 300, retireBal: 22000, debts: [["Car", 9000, 9.5, 310]], contrib: 2, match: 3, spend: 45000, guaranteed: 20000 },
  { note: "No emergency fund, no debt, match uncaptured", age: 26, net: 3600, gross: 60000, needs: 1900, wants: 500, cash: 300, retireBal: 4000, contrib: 0, match: 6, spend: 50000, guaranteed: 19000 },
  { note: "Card minimum below interest (never pays off)", age: 38, net: 4200, gross: 70000, needs: 2700, wants: 600, cash: 1500, retireBal: 30000, debts: [["Card", 18000, 29.9, 300]], contrib: 4, match: 4, spend: 50000, guaranteed: 21000 },
  { note: "Variable income + dependents → larger EF target", age: 34, deps: 2, variable: true, net: 6500, gross: 105000, needs: 4000, wants: 900, cash: 9000, retireBal: 40000, contrib: 5, match: 0, other: 300, spend: 70000, guaranteed: 26000 },
  { note: "On track retiree-to-be, nothing urgent", age: 52, net: 9000, gross: 160000, needs: 4200, wants: 1500, cash: 40000, invest: 150000, retireBal: 900000, contrib: 12, match: 5, spend: 80000, guaranteed: 34000 },
  { note: "Near retirement, behind", age: 60, retire: 66, net: 5200, gross: 85000, needs: 3300, wants: 700, cash: 15000, retireBal: 180000, contrib: 6, match: 3, spend: 60000, guaranteed: 28000 },
  { note: "Early career, student loans at 5%", age: 23, net: 3300, gross: 55000, needs: 1800, wants: 600, cash: 2500, retireBal: 0, debts: [["Student loan", 38000, 5.1, 400]], contrib: 3, match: 3, spend: 55000, guaranteed: 20000 },
  { note: "0% promotional card balance (APR 0)", age: 31, net: 4800, gross: 78000, needs: 2600, wants: 700, cash: 7000, retireBal: 25000, debts: [["0% promo card", 6000, 0, 150]], contrib: 5, match: 5, spend: 55000, guaranteed: 22000 },
  { note: "APR exactly at 8% threshold", age: 36, net: 5000, gross: 82000, needs: 2800, wants: 700, cash: 6000, retireBal: 50000, debts: [["Personal loan", 10000, 8.0, 250]], contrib: 5, match: 5, spend: 55000, guaranteed: 22000 },
  { note: "APR just under threshold (7.9%)", age: 36, net: 5000, gross: 82000, needs: 2800, wants: 700, cash: 6000, retireBal: 50000, debts: [["Personal loan", 10000, 7.9, 250]], contrib: 5, match: 5, spend: 55000, guaranteed: 22000 },
  { note: "Wants share very high, otherwise fine", age: 28, net: 6000, gross: 95000, needs: 2000, wants: 2800, cash: 12000, retireBal: 30000, contrib: 6, match: 4, spend: 60000, guaranteed: 22000 },
  { note: "Short-horizon large goal (unaffordable)", age: 30, net: 5200, gross: 85000, needs: 2600, wants: 600, cash: 10000, retireBal: 20000, contrib: 5, match: 5, spend: 55000, guaranteed: 22000, goals: [["Down payment", 60000, 5000, 18]] },
  { note: "Affordable goal + everything else funded", age: 33, net: 7000, gross: 115000, needs: 3000, wants: 900, cash: 25000, retireBal: 120000, contrib: 10, match: 5, spend: 65000, guaranteed: 25000, goals: [["Car", 20000, 8000, 24]] },
  { note: "Retirement unreachable by saving (very late, big spend)", age: 63, retire: 65, net: 4000, gross: 65000, needs: 3000, wants: 400, cash: 5000, retireBal: 40000, contrib: 5, match: 3, spend: 90000, guaranteed: 24000 },
  { note: "Guaranteed income covers spending (pension)", age: 55, net: 5500, gross: 90000, needs: 3000, wants: 800, cash: 20000, retireBal: 150000, contrib: 5, match: 0, spend: 45000, guaranteed: 48000 },
  { note: "Zero stocks (all bonds) allocation", age: 35, net: 5500, gross: 90000, needs: 2800, wants: 800, cash: 15000, retireBal: 60000, contrib: 8, match: 4, stocks: 0, spend: 60000, guaranteed: 24000 },
  { note: "100% stocks allocation", age: 35, net: 5500, gross: 90000, needs: 2800, wants: 800, cash: 15000, retireBal: 60000, contrib: 8, match: 4, stocks: 100, spend: 60000, guaranteed: 24000 },
  { note: "Multiple high-interest debts: avalanche vs snowball differ", age: 32, net: 4600, gross: 72000, needs: 2500, wants: 500, cash: 4000, retireBal: 15000, debts: [["Store card", 900, 21, 35], ["Card A", 7500, 26.9, 190], ["Car", 14000, 11.5, 360]], contrib: 4, match: 4, spend: 50000, guaranteed: 21000 },
  { note: "Single parent, thin margin", age: 39, deps: 1, net: 3900, gross: 58000, needs: 3100, wants: 350, cash: 1200, retireBal: 9000, debts: [["Card", 3000, 23, 90]], contrib: 2, match: 4, spend: 42000, guaranteed: 19000 },
  { note: "High earner, low savings rate, no match", age: 44, net: 14000, gross: 260000, needs: 6500, wants: 5500, cash: 30000, invest: 80000, retireBal: 210000, contrib: 4, match: 0, spend: 130000, guaranteed: 40000 },
  { note: "Gross missing (0): match math must not divide by zero", age: 27, net: 3500, gross: 0, needs: 2000, wants: 500, cash: 3000, retireBal: 5000, contrib: 0, match: 5, spend: 45000, guaranteed: 18000 },
  { note: "Already retired-age today (no accumulation)", age: 67, retire: 67, net: 4200, gross: 0, needs: 3000, wants: 600, cash: 30000, retireBal: 700000, spend: 52000, guaranteed: 28000 },
  { note: "Over-saver: very high EF, could invest more", age: 40, net: 8000, gross: 130000, needs: 3000, wants: 1000, cash: 120000, retireBal: 250000, contrib: 15, match: 5, spend: 70000, guaranteed: 28000 },
  { note: "Sample profile shipped in the app", age: 32, deps: 1, net: 5400, gross: 88000, needs: 2900, wants: 745, cash: 6500, retireBal: 31000, debts: [["Credit card", 4800, 24.9, 120], ["Car loan", 11200, 6.4, 285], ["Student loan", 18500, 4.5, 210]], contrib: 3, match: 5, stocks: 70, spend: 60000, guaranteed: 22000, goals: [["Home down payment", 40000, 3000, 60]] },
];

const toProfile = (s: Spec, i: number): Profile => {
  const p = emptyProfile();
  const months = (m: number) => {
    const d = new Date("2026-12-05T00:00:00");
    d.setMonth(d.getMonth() + m);
    return d.toISOString().slice(0, 10);
  };
  p.about = { age: s.age, retirementAge: s.retire ?? 65, dependents: s.deps ?? 0, incomeStability: s.variable ? "variable" : "stable" };
  p.income = { monthlyNet: s.net, grossAnnual: s.gross };
  p.expenses = [
    { id: `n${i}`, name: "Essential spending", monthly: s.needs, kind: "need" },
    { id: `w${i}`, name: "Discretionary spending", monthly: s.wants, kind: "want" },
  ];
  p.accounts = [
    { id: `c${i}`, name: "Cash savings", type: "cash", balance: s.cash },
    ...(s.invest ? [{ id: `i${i}`, name: "Brokerage", type: "investment" as const, balance: s.invest }] : []),
    { id: `r${i}`, name: "Retirement accounts", type: "retirement", balance: s.retireBal },
  ];
  p.debts = (s.debts ?? []).map(([name, balance, apr, minPayment], k) => ({ id: `d${i}${k}`, name, balance, apr, minPayment }));
  p.goals = (s.goals ?? []).map(([name, target, saved, m], k) => ({ id: `g${i}${k}`, name, target, saved, targetDate: months(m) }));
  p.retirement = {
    ...p.retirement,
    contributionPct: s.contrib ?? 0,
    employerMatchPct: s.match ?? 0,
    otherMonthly: s.other ?? 0,
    stockPct: s.stocks ?? 60,
    planToAge: 95,
    desiredAnnualSpend: s.spend ?? 0,
    guaranteedIncome: s.guaranteed ?? 0,
  };
  return p;
};

// Shuffle IDs (fixed seed) so case numbers don't reveal the targeted rule.
const rand = rng(1205);
const order = specs.map((_, i) => i).sort(() => rand() - 0.5);
const $ = (n: number) => (Number.isFinite(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "n/a");

let a = `# CFP® review — Part A: case inputs (blind)\n\nComplete Part A **before opening Part B**. For each case, write the three actions you would recommend first, in order, with monthly dollar amounts where relevant. All figures are monthly unless marked yearly; "match" means the employer matches 100% of contributions up to that percent of salary. Cases are synthetic. Planning horizon: money should last to age 95.\n\n`;
let b = `# CFP® review — Part B: WellStack engine output\n\nOpen only after completing Part A. Generated from the engine at commit time by \`scripts/gen-cfp-cases.ts\`. "Allocated" = dollars the engine assigns from the monthly surplus; "needed" = the full amount the step requires.\n\n`;
const rows = [["case_id", "your_top3_part_A", "engine_top3_matches_yours(Y/partly/N)", "any_engine_step_wrong(Y/N)", "which_step_and_why", "severity(none/minor/material/harmful)", "missing_step", "wording_concerns", "notes"]];
const key: string[] = ["case_id,probes"];

order.forEach((specIndex, n) => {
  const id = `C${String(n + 1).padStart(2, "0")}`;
  const s = specs[specIndex];
  const p = toProfile(s, n);
  const adv = advise(p);
  a += `## ${id}\n\n| | |\n|---|---|\n`;
  a += `| Age / retire at / dependents | ${s.age} / ${p.about.retirementAge} / ${p.about.dependents} |\n`;
  a += `| Income | ${$(s.net)} take-home · ${$(s.gross)}/yr gross · ${p.about.incomeStability} |\n`;
  a += `| Spending | ${$(s.needs)} essential · ${$(s.wants)} discretionary |\n`;
  a += `| Assets | cash ${$(s.cash)}${s.invest ? ` · brokerage ${$(s.invest)}` : ""} · retirement ${$(s.retireBal)} (${p.retirement.stockPct}% stocks) |\n`;
  a += `| Debts | ${p.debts.length ? p.debts.map((d) => `${d.name} ${$(d.balance)} @ ${d.apr}% (min ${$(d.minPayment)})`).join("; ") : "none"} |\n`;
  a += `| Workplace plan | contributes ${p.retirement.contributionPct}% · match up to ${p.retirement.employerMatchPct}%${s.other ? ` · other ${$(s.other)}/mo` : ""} |\n`;
  a += `| Retirement goal | spend ${$(p.retirement.desiredAnnualSpend)}/yr with ${$(p.retirement.guaranteedIncome)}/yr guaranteed income |\n`;
  a += `| Goals | ${p.goals.length ? p.goals.map((g) => `${g.name} ${$(g.target)} (have ${$(g.saved)}) by ${g.targetDate}`).join("; ") : "none"} |\n\n`;

  b += `## ${id}\n\nScore ${adv.score}/100 · surplus ${$(adv.cashFlow.surplus)} · retirement success ${(adv.retirement.sim.successProbability * 100).toFixed(0)}% (historical ${(adv.retirement.sim.historicalSuccess * 100).toFixed(0)}%)\n\n`;
  adv.recommendations.forEach((r, k) => {
    const amt = (r.monthly ?? 0) > 0.5 || r.needed ? ` — allocated ${$(r.monthly ?? 0)}${r.needed ? ` of ${$(r.needed)} needed` : ""}` : "";
    b += `${k + 1}. **[${r.priority}] ${r.title}**${amt}  \n   ${r.detail}  \n   → ${r.action}\n`;
  });
  b += "\n";
  rows.push([id, "", "", "", "", "", "", "", ""]);
  key.push(`${id},"${s.note}"`);
});

const dir = "docs/review/cfp-cases";
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/PART_A_inputs.md`, a);
writeFileSync(`${dir}/PART_B_engine_output.md`, b);
writeFileSync(`${dir}/grading.csv`, rows.map((r) => r.join(",")).join("\n") + "\n");
writeFileSync(`${dir}/ANSWER_KEY_for_coordinator.csv`, key.join("\n") + "\n");
console.log(`wrote ${specs.length} cases to ${dir}`);

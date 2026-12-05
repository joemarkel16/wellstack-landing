/**
 * Summarises docs/strategy/employer-plan-facts.csv: facts about employer plans, never about
 * people. It answers two questions for the employer-plan database idea: how hard are these facts
 * to find, and how often do participants share an employer?
 *
 *   npx tsx scripts/plan-facts.ts docs/strategy/employer-plan-facts.csv
 */
import { readFileSync } from "node:fs";
import { median, parseCsv } from "./audit-score";

export interface PlanFactsSummary {
  plans: number;
  employers: number;
  /** Employers recorded more than once: what a shared database would have saved. */
  repeatEmployers: number;
  medianMinutesToFind: number | null;
  /** Of rows with an answer, the share found without asking HR. */
  shareFoundWithoutHr: number | null;
  /** Rows with a match formula recorded, and how many distinct formulas. */
  withFormula: number;
  distinctFormulas: number;
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function summarise(rows: Record<string, string>[]): PlanFactsSummary {
  const filled = rows.filter((r) => norm(r["employer"]));
  const counts = new Map<string, number>();
  for (const r of filled) counts.set(norm(r["employer"]), (counts.get(norm(r["employer"])) ?? 0) + 1);
  const minutes = filled.map((r) => (r["minutes_to_find"] ?? "").trim()).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  const hr = filled.map((r) => norm(r["found_without_hr(Y/N)"])).filter((v) => /^[yn]/.test(v));
  const formulas = filled.map((r) => norm(r["match_formula"])).filter(Boolean);
  return {
    plans: filled.length,
    employers: counts.size,
    repeatEmployers: [...counts.values()].filter((n) => n > 1).length,
    medianMinutesToFind: minutes.length ? median(minutes) : null,
    shareFoundWithoutHr: hr.length ? hr.filter((v) => v.startsWith("y")).length / hr.length : null,
    withFormula: formulas.length,
    distinctFormulas: new Set(formulas).size,
  };
}

export function format(s: PlanFactsSummary): string {
  const or = (v: string | null) => v ?? "–";
  return [
    `Plans recorded: ${s.plans}, at ${s.employers} employers (${s.repeatEmployers} seen more than once)`,
    `Median minutes to find the plan facts: ${or(s.medianMinutesToFind === null ? null : String(s.medianMinutesToFind))}`,
    `Found without asking HR: ${or(s.shareFoundWithoutHr === null ? null : Math.round(s.shareFoundWithoutHr * 100) + "%")}`,
    `Match formulas recorded: ${s.withFormula} (${s.distinctFormulas} different)`,
  ].join("\n");
}

if (process.argv[1]?.endsWith("plan-facts.ts")) {
  console.log(format(summarise(parseCsv(readFileSync(process.argv[2] ?? "docs/strategy/employer-plan-facts.csv", "utf8")))));
}

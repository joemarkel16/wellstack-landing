// Run: npx tsx --test scripts/plan-facts.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseCsv } from "./audit-score";
import { summarise } from "./plan-facts";

const H = readFileSync(new URL("../docs/strategy/employer-plan-facts.csv", import.meta.url), "utf8").trim();
const col = (name: string) => H.split(",").indexOf(name);
const row = (vals: Record<string, string>) => {
  const cells = H.split(",").map(() => "");
  for (const [k, v] of Object.entries(vals)) cells[col(k)] = v;
  return cells.join(",");
};

test("the shipped template is empty and summarises to nothing", () => {
  const s = summarise(parseCsv(H + "\n"));
  assert.equal(s.plans, 0);
  assert.equal(s.medianMinutesToFind, null);
});

test("counts employers, repeats, minutes and formulas", () => {
  const csv = [
    H,
    row({ employer: "Acme Co", match_formula: '"100% up to 5%"', minutes_to_find: "12", "found_without_hr(Y/N)": "Y" }),
    row({ employer: " acme  co", match_formula: '"100% up to 5%"', minutes_to_find: "4", "found_without_hr(Y/N)": "Y" }),
    row({ employer: "Beta Health", match_formula: '"50% up to 6%"', minutes_to_find: "30", "found_without_hr(Y/N)": "N" }),
    row({ employer: "Gamma", minutes_to_find: "n/a" }),
    row({ employer: "Delta" }), // blank minutes are not zero minutes
  ].join("\n");
  const s = summarise(parseCsv(csv));
  assert.equal(s.plans, 5);
  assert.equal(s.employers, 4);
  assert.equal(s.repeatEmployers, 1);
  assert.equal(s.medianMinutesToFind, 12);
  assert.equal(Math.round((s.shareFoundWithoutHr ?? 0) * 100), 67);
  assert.equal(s.withFormula, 3);
  assert.equal(s.distinctFormulas, 2);
});

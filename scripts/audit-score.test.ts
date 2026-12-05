// Run: npx tsx --test scripts/audit-score.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv, score } from "./audit-score";

const H =
  "participant_id,session_date,opportunity_id,applies(Y/N),inputs_summary,identified_usd_per_yr,one_time_usd,effort(5min/1hr/weekend),confidence(high/med/low),assumption_notes,planned_this_week(Y/N),followup_date,captured(Y/N),captured_usd_per_yr,would_pay_79(Y/N/price),comments";
const row = (id: string, code: string, applies: string, yearly = "", oneTime = "", captured = "", capturedYearly = "", pay = "", notes = "") =>
  [id, "", code, applies, "", yearly, oneTime, "", "", notes, "", "", captured, capturedYearly, pay, ""].join(",");

test("parses quoted commas, quotes and line breaks", () => {
  const rows = parseCsv(`a,b\n"x, ""y""\nz",2\n`);
  assert.deepEqual(rows, [{ a: 'x, "y"\nz', b: "2" }]);
});

test("scores medians, capture share and moves, keeping yearly and one-time apart", () => {
  const csv = [
    H,
    row("P01", "F1", "Y", "960", "", "Y", "960", "Y"),
    row("P01", "F12", "Y", "", '"1,421"'),
    row("P01", "F8 (display only - never counted)", "Y", "5000"),
    row("P02", "F2", "Y", "120", "", "N", "", "N", '"rate, not sure"'),
    row("P03", "F3", "Y", "500", "", "Y", "250", "$49"),
    row("P03", "PRO (signal shown - never counted)", "Y", "999"),
    row("P04", "F1", "", ""),
  ].join("\n");
  const s = score(parseCsv(csv));
  assert.equal(s.participants, 3);
  assert.deepEqual(s.skipped, ["P04"]);
  assert.equal(s.medianYearly, 500);
  assert.equal(s.medianOneTime, 0);
  assert.equal(Math.round(s.shareCapturing * 100), 67);
  assert.equal(s.medianCapturedYearly, 250);
  assert.deepEqual(s.wouldPay, { yes: 1, answered: 3 });
  assert.deepEqual(s.byMove.map((m) => m.code), ["F12", "F1", "F3", "F2"]);
  assert.equal(s.bars[0].met, true);
  assert.equal(s.bars[3].met, true); // 1 of 3 = 33%
});

test("an empty template scores nothing and claims nothing", () => {
  const s = score(parseCsv([H, row("P01", "F1", ""), row("P01", "F2", "")].join("\n")));
  assert.equal(s.participants, 0);
  assert.ok(s.bars.every((b) => b.met === null));
});

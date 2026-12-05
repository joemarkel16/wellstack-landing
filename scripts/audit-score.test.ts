// Run: npx tsx --test scripts/audit-score.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv, parseQuestions, score } from "./audit-score";

const H =
  "participant_id,session_date,opportunity_id,applies(Y/N),inputs_summary,identified_usd_per_yr,one_time_usd,effort(5min/1hr/weekend),confidence(high/med/low),assumption_notes,planned_this_week(Y/N),followup_date,captured(Y/N),captured_usd_per_yr,would_pay_79(Y/N/price),comments,questions_asked,found_again_next_year(Y/N),first_feature";
const row = (id: string, code: string, applies: string, yearly = "", oneTime = "", captured = "", capturedYearly = "", pay = "", notes = "", questions = "", again = "", feature = "") =>
  [id, "", code, applies, "", yearly, oneTime, "", "", notes, "", "", captured, capturedYearly, pay, "", questions, again, feature].join(",");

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
  assert.equal(s.bars.find((b) => b.name.startsWith("Would pay"))?.met, true); // 1 of 3 = 33%
});

test("an empty template scores nothing and claims nothing", () => {
  const s = score(parseCsv([H, row("P01", "F1", ""), row("P01", "F2", "")].join("\n")));
  assert.equal(s.participants, 0);
  assert.ok(s.bars.every((b) => b.met === null));
});

test("the shipped tracker template parses and scores nothing", async () => {
  const { readFileSync } = await import("node:fs");
  const rows = parseCsv(readFileSync(new URL("../docs/strategy/concierge-audit-tracker.csv", import.meta.url), "utf8"));
  assert.ok(rows.every((r) => "questions_asked" in r));
  const s = score(rows);
  assert.equal(s.participants, 0);
  assert.equal(s.questions.total, 0);
  assert.ok(rows.every((r) => "first_feature" in r));
});

test("first_feature: one answer per participant, from any row; unknown and missing are listed", () => {
  const csv = [
    H,
    row("P01", "F1", "Y", "100"),
    row("P01", "Q", "", "", "", "", "", "", "", "", "", " Decoder "),
    row("P02", "F2", "Y", "50", "", "", "", "", "", "", "", "assistant"),
    row("P03", "F3", "Y", "10", "", "", "", "", "", "", "", "chatbot"),
    row("P04", "F4", "Y", "10"),
    row("P05", "F1", "", "", "", "", "", "", "", "", "", "recap"),
  ].join("\n");
  const f = score(parseCsv(csv)).features;
  assert.equal(f.counts.decoder, 1);
  assert.equal(f.counts.assistant, 1);
  assert.equal(f.counts.recap, 0); // P05 never started
  assert.deepEqual(f.unknown, ["P03: chatbot"]);
  assert.deepEqual(f.unanswered, ["P04"]);
});

test("questions are split on semicolons and tagged; untagged ones count as other", () => {
  assert.deepEqual(parseQuestions(" where: match formula? ;WHAT : pay off loan or invest?; huh "), [
    { kind: "where", text: "match formula?", tagged: true },
    { kind: "what", text: "pay off loan or invest?", tagged: true },
    { kind: "other", text: "huh", tagged: false },
  ]);
  assert.deepEqual(parseQuestions(""), []);
});

test("tallies questions by kind and participant, and never counts Q rows as money", () => {
  const csv = [
    H,
    row("P01", "F1", "Y", "960", "", "", "", "", "", '"where: where is my match formula?; move: why only up to 6%?"'),
    row("P01", "Q (questions only - never counted)", "Y", "5000", "", "", "", "", "", '"what: should I buy a house?; where: what is my HSA balance?"'),
    row("P02", "F2", "Y", "120", "", "", "", "", "", "where: which rate is mine?"),
    row("P03", "F3", "Y", "500", "", "", "", "", "", "is this safe"),
  ].join("\n");
  const s = score(parseCsv(csv));
  assert.equal(s.medianYearly, 500); // 960, 120, 500: the Q row's 5000 is ignored
  assert.equal(s.questions.total, 6);
  assert.deepEqual(s.questions.byKind.where, { questions: 3, participants: 2 });
  assert.deepEqual(s.questions.byKind.what, { questions: 1, participants: 1 });
  assert.deepEqual(s.questions.byKind.move, { questions: 1, participants: 1 });
  assert.deepEqual(s.questions.byKind.other, { questions: 1, participants: 1 });
  assert.deepEqual(s.questions.what, ["P01: should I buy a house?"]);
  assert.deepEqual(s.questions.untagged, ["P03: is this safe"]);
});

test("next-year money: yearly and one-time on rows marked Y, blanks reported", () => {
  const csv = [
    H,
    row("P01", "F1", "Y", "960", "", "", "", "", "", "", "N"),
    row("P01", "F6", "Y", "180", "", "", "", "", "", "", "Y"),
    row("P01", "F12", "Y", "", "500", "", "", "", "", "", "Y"),
    row("P02", "F2", "Y", "120", "", "", "", "", "", "", ""),
    row("P03", "F3", "Y", "300", "", "", "", "", "", "", "N"),
  ].join("\n");
  const s = score(parseCsv(csv));
  assert.equal(s.medianFoundAgain, 0); // 680, 0, 0
  assert.equal(s.foundAgainUnanswered, 1);
  const s2 = score(parseCsv([H, row("P01", "F6", "Y", "180", "", "", "", "", "", "", "Y"), row("P02", "F6", "Y", "60", "", "", "", "", "", "", "y")].join("\n")));
  assert.equal(s2.medianFoundAgain, 120);
});
